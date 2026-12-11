import pytest
from fastapi.testclient import TestClient

from api.main import DB_PATH, app

pytestmark = pytest.mark.skipif(not DB_PATH.exists(), reason="run data/build_db.py first")
client = TestClient(app)


def test_providers():
    r = client.get("/api/providers")
    assert r.status_code == 200
    ids = {p["id"] for p in r.json()}
    assert {"aws", "az", "gcloud"} <= ids


def test_tree_root_and_child():
    root = client.get("/api/tree/aws").json()
    assert any(c["name"] == "s3" for c in root)
    s3 = client.get("/api/tree/aws", params={"path": "s3"}).json()
    assert any(c["name"] == "cp" and not c["is_group"] for c in s3)


def test_command_detail():
    r = client.get("/api/commands/aws/s3/cp")
    assert r.status_code == 200
    d = r.json()
    assert d["full_command"] == "aws s3 cp"
    assert [b["name"] for b in d["breadcrumbs"]] == ["s3", "cp"]
    assert any(o["name"] == "--sse" for o in d["options"])
    assert d["controls"] == []  # no rule claims a control for a plain copy


def test_az_option_parsing():
    d = client.get("/api/commands/az/account/lock/create").json()
    lock_type = next(o for o in d["options"] if o["name"] == "--lock-type")
    assert lock_type["required"] and "-t" in lock_type["aliases"]


def test_command_404():
    assert client.get("/api/commands/aws/nope/nothing").status_code == 404


def test_search_ranks_path_matches():
    d = client.get("/api/search", params={"q": "s3 cp", "provider": "aws"}).json()
    assert d["total"] > 0
    assert d["hits"][0]["full_command"] == "aws s3 cp"


def test_search_cross_provider_and_safe_input():
    d = client.get("/api/search", params={"q": "list buckets"}).json()
    assert d["total"] > 0
    # FTS syntax characters must not cause errors
    assert client.get("/api/search", params={"q": 'foo" OR (bar*'}).status_code == 200


def test_control_detail():
    d = client.get("/api/controls/au-9", params={"provider": "aws", "limit": 5}).json()
    assert d["id"] == "AU-9" and len(d["commands"]) <= 5
    assert all(c["provider"] == "aws" for c in d["commands"])
    assert d["nist_url"].startswith("https://csrc.nist.gov/") and d["nist_url"].endswith("AU-9")
    assert not d["description"].lower().startswith("au-9")  # id/title echo stripped
    assert d["provider_counts"]["aws"] > 0 and d["command_count"] >= sum(d["provider_counts"].values())


def test_command_controls_have_links_and_text():
    d = client.get("/api/commands/aws/iam/create-user").json()
    ids = [c["id"] for c in d["controls"]]
    assert "AC-2" in ids
    c = d["controls"][0]
    assert c["nist_url"].endswith(c["id"]) and c["description"] and c["reason"] and c["method"] in ("rule", "reviewed")


def test_rule_mappings_are_explicit_and_honest():
    # No rule covers a plain copy, so no control is claimed (v1 guessed CP-1).
    assert client.get("/api/commands/aws/s3/cp").json()["controls"] == []
    expected = {
        "aws/cloudtrail/create-trail": {"AU-2", "AU-12"},
        "aws/s3api/put-bucket-encryption": {"SC-28", "SC-13"},
        "aws/ec2/authorize-security-group-ingress": {"SC-7", "AC-4"},
        "aws/kms/create-key": {"SC-12"},
    }
    for path, ids in expected.items():
        got = {c["id"] for c in client.get(f"/api/commands/{path}").json()["controls"]}
        assert ids <= got, (path, got)


def test_no_withdrawn_controls_are_mapped():
    for c in client.get("/api/controls").json():
        if c["withdrawn"]:
            assert c["command_count"] == 0, c["id"]


def test_controls_list():
    d = client.get("/api/controls").json()
    assert len(d) == 324 and all(c["nist_url"] for c in d)
    pl6 = next(c for c in d if c["id"] == "PL-6")
    assert pl6["withdrawn"]


from api.semantic import INDEX, parse_question  # noqa: E402

needs_index = pytest.mark.skipif(not INDEX.available, reason="run data/build_embeddings.py first")


def test_parse_question():
    text, providers, controls = parse_question("How do I list buckets in Azure and GCP for AC-2?")
    assert providers == ["az", "gcloud"] and controls == ["AC-2"]
    assert "buckets" in text and "azure" not in text.lower()


@needs_index
def test_ask_best_per_cloud():
    d = client.get("/api/ask", params={"q": "list storage buckets"}).json()
    providers = [b["provider"] for b in d["best"]]
    assert len(providers) == len(set(providers)) >= 3  # one per cloud
    assert any("bucket" in b["full_command"] for b in d["best"])


@needs_index
def test_ask_cloud_filter_and_control():
    d = client.get("/api/ask", params={"q": "create a virtual machine in azure"}).json()
    assert d["providers"] == ["az"] and all(h["provider"] == "az" for h in d["best"] + d["related"])
    d = client.get("/api/ask", params={"q": "AC-2 account management"}).json()
    assert d["controls"][0]["id"] == "AC-2"


@needs_index
def test_ask_finds_by_meaning():
    # Keyword search alone found only 1 result for this; meaning search should find several clouds.
    d = client.get("/api/ask", params={"q": "encrypt disk"}).json()
    assert len(d["best"]) >= 2


@needs_index
@pytest.mark.parametrize("question, expected", [
    ("list storage buckets", {"aws s3api list-buckets", "gcloud storage buckets list", "oci os bucket list"}),
    ("create a kubernetes cluster", {"aws eks create-cluster", "az aks create", "gcloud container clusters create"}),
    ("delete a dns record", {"gcloud dns record-sets delete"}),
    ("take a snapshot of a disk in azure", {"az snapshot create"}),
    ("store a secret", {"aws secretsmanager create-secret", "az keyvault secret set", "gcloud secrets create"}),
    ("enable audit logging", {"aws cloudtrail start-logging"}),
])
def test_ask_known_answers(question, expected):
    best = {b["full_command"] for b in client.get("/api/ask", params={"q": question}).json()["best"]}
    assert expected <= best, f"missing {expected - best}"


@needs_index
@pytest.mark.parametrize("question, command", [
    ("what nist control maps to aws iam create-user command", "aws iam create-user"),
    ("which controls apply to `az keyvault secret set`?", "az keyvault secret set"),
    ("NIST mapping for gcloud projects add-iam-policy-binding", "gcloud projects add-iam-policy-binding"),
])
def test_ask_controls_for_command(question, command):
    d = client.get("/api/ask", params={"q": question}).json()
    cc = d["command_controls"]
    assert cc["command"]["full_command"] == command and cc["controls"]
    provider, path = command.split(" ", 1)
    page = client.get(f"/api/commands/{provider}/{path.replace(' ', '/')}").json()
    assert [c["id"] for c in cc["controls"]] == [c["id"] for c in page["controls"]]  # same ranking as the NIST tab
    assert all(b["provider"] != provider for b in d["best"])  # equivalents come from other clouds


@needs_index
def test_ask_control_question_without_command_suggests_controls():
    d = client.get("/api/ask", params={"q": "what controls apply to enabling audit logging"}).json()
    assert d["command_controls"] is None and any(c["id"].startswith("AU-") for c in d["controls"])


def _ask(q, prev=None):
    p = {"q": q}
    if prev:
        cmds = ([prev["command_controls"]["command"]["full_command"]] if prev["command_controls"] else []) + \
               [b["full_command"] for b in prev["best"]]
        p.update(ctx_topic=prev["topic"], ctx_commands=";".join(cmds), ctx_providers=",".join(prev["providers"]),
                 ctx_mode=prev["mode"])
    return client.get("/api/ask", params=p).json()


@needs_index
def test_ask_follow_up_conversation():
    a = _ask("store a secret")
    b = _ask("what about in azure?", a)
    assert b["providers"] == ["az"] and b["best"][0]["full_command"] == "az keyvault secret set"
    assert "store secret" in b["interpreted_as"]
    c = _ask("which nist controls apply to that?", b)
    assert c["mode"] == "controls" and c["command_controls"]["command"]["full_command"] == "az keyvault secret set"
    assert {"IA-5", "SC-28"} <= {x["id"] for x in c["command_controls"]["controls"]}
    d = _ask("and in aws?", c)
    assert d["mode"] == "controls" and d["command_controls"]["command"]["provider"] == "aws"
    assert d["summary"].startswith("`aws ")


@needs_index
def test_ask_new_question_is_not_treated_as_follow_up():
    a = _ask("store a secret")
    b = _ask("create a kubernetes cluster", a)
    assert b["interpreted_as"] is None and "aws eks create-cluster" in {x["full_command"] for x in b["best"]}


def test_app_page_is_rechecked_but_hashed_assets_are_kept(tmp_path, monkeypatch):
    """The page must be re-checked on every visit (or a stale copy hides new features after a deploy); hashed files may be cached for good."""
    import api.main as m
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>x</title>")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    monkeypatch.setattr(m, "WEB_DIST", tmp_path)
    c = TestClient(m.app)
    assert c.get("/").headers["cache-control"] == "no-cache"
    assert c.get("/aws/s3/cp").headers["cache-control"] == "no-cache"  # an app route serves the same page
    assert c.get("/favicon.svg").headers["cache-control"] == "no-cache"
    assert "immutable" in c.get("/assets/index-abc123.js").headers["cache-control"]

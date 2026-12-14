"""Azure source text lost every " d", " e", " i", " q", " r", " u" and " R". data/repair_text.py puts them back."""
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data"))

from repair_text import AzureTextFixer  # noqa: E402

SRC = ROOT / "data" / "source"


@pytest.fixture(scope="module")
def fix():
    return AzureTextFixer.from_sources(SRC)


@pytest.mark.parametrize(
    "damaged, expected",
    [
        ("Manage Azure subscriptionnformation.", "Manage Azure subscription information."),
        ("Show this help message andxit.", "Show this help message and exit."),
        ("Increase logging verbosity to show allebug logs.", "Increase logging verbosity to show all debug logs."),
        ("Only showrrors, suppressing warnings.", "Only show errors, suppressing warnings."),
        ("JMESPathuery string. See http://jmespath.org/ for morenformation andxamples.",
         "JMESPath query string. See http://jmespath.org/ for more information and examples."),
        ("Group az adser : Manage Microsoft Entrasers.", "Group az ad user : Manage Microsoft Entra users."),
        ("Manage Azure access control (AzureBAC)", "Manage Azure access control (Azure RBAC)"),
        ("preview andnderevelopment.eference and support levels", "preview and under development. Reference and support levels"),
        ("Name ofesource group.", "Name of resource group."),
    ],
)
def test_repairs_damaged_text(fix, damaged, expected):
    assert fix(damaged) == expected


@pytest.mark.parametrize(
    "intact",
    [
        "Allowed values: json, jsonc, none, table, tsv, yaml, yamlc. Default: json.",
        "https://aka.ms/CLI_refstatus",
        "keyvault cosmosdb webapp vnet servicebus functionapp aks acr apim signalr",
        "ContentAwareEncodingExperimental, Multiples are allowed.",
        "Use the contoso registry at azurecr.io",
    ],
)
def test_leaves_intact_text_alone(fix, intact):
    assert fix(intact) == intact


def test_built_database_has_no_known_damage():
    import sqlite3

    db_path = ROOT / "data" / "cloud.db"
    if not db_path.exists():
        pytest.skip("cloud.db not built")
    db = sqlite3.connect(db_path)
    row = db.execute("SELECT description FROM commands WHERE provider='az' AND path='account'").fetchone()
    assert row and "subscription information" in row[0]

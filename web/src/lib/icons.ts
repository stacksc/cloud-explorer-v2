import {
  Activity, Boxes, Database, Eye, FolderTree, HardDrive, KeyRound, List, MessageSquare, Network, Pencil, Play, Plus, Receipt,
  Server, Settings, Sparkles, Square, Terminal, Trash2, Users, type LucideIcon,
} from "lucide-react";

const words = (name: string) => name.toLowerCase().split(/[-_.\s]+/).filter(Boolean);
const anyOf = (tokens: string[], list: string[]) => tokens.some((t) => list.includes(t));

/** Service groups: pick an icon from what the name is about, e.g. s3 → drive, vpc → network, iam → people. */
const GROUPS: [string[], LucideIcon][] = [
  [["sql", "db", "database", "rds", "dynamodb", "cosmosdb", "redis", "mysql", "postgres", "postgresql", "mongodb", "bigquery", "spanner", "bigtable", "firestore", "datastore", "table", "cache", "elasticache"], Database],
  [["s3", "storage", "bucket", "blob", "disk", "volume", "ebs", "efs", "fsx", "file", "files", "backup", "snapshot", "glacier", "drive", "oss", "cos", "nas"], HardDrive],
  [["network", "networks", "vpc", "vnet", "subnet", "dns", "route", "route53", "lb", "elb", "load", "gateway", "firewall", "cdn", "vpn", "nat", "nsg", "cloudfront", "networking", "peering", "ip"], Network],
  [["iam", "user", "users", "role", "roles", "policy", "policies", "identity", "ad", "ram", "sso", "sts", "principal", "account", "accounts", "organization", "organizations", "rbac", "permission", "permissions", "group", "groups", "sp", "app", "cognito", "auth", "login"], Users],
  [["kms", "key", "keys", "keyvault", "secret", "secrets", "vault", "cert", "certificate", "certificates", "acm", "ssm", "crypto", "encryption"], KeyRound],
  [["k8s", "kubernetes", "eks", "aks", "gke", "oke", "ack", "container", "containers", "docker", "ecr", "acr", "registry", "cluster", "clusters", "ecs", "fargate", "helm"], Boxes],
  [["monitor", "monitoring", "log", "logs", "logging", "metric", "metrics", "trace", "alarm", "cloudwatch", "insights", "audit", "cloudtrail", "event", "events", "diagnostic", "observability"], Activity],
  [["ai", "ml", "sagemaker", "bedrock", "cognitive", "vision", "speech", "model", "models", "openai", "machine", "learning", "ovhai", "notebook", "inference"], Sparkles],
  [["billing", "cost", "costs", "budget", "budgets", "price", "pricing", "invoice", "usage", "consumption"], Receipt],
  [["queue", "queues", "sqs", "sns", "topic", "topics", "message", "messaging", "pubsub", "kafka", "stream", "streams", "kinesis", "servicebus", "eventbridge", "notification", "notifications"], MessageSquare],
  [["compute", "ec2", "vm", "vms", "vmss", "instance", "instances", "server", "servers", "lambda", "function", "functions", "batch", "ecs", "ecs", "lightsail", "ecs", "webapp", "appservice", "ecs"], Server],
  [["config", "configure", "settings", "setting", "profile", "version", "extension", "extensions", "init", "feedback", "upgrade"], Settings],
];

/** Commands: pick an icon from the verb at the front of the name. */
const VERBS: [string[], LucideIcon][] = [
  [["list", "ls", "query", "search", "find", "scan"], List],
  [["create", "add", "new", "register", "import", "attach", "enable", "upload", "cp", "copy", "mb", "associate", "grant", "invite", "start-"], Plus],
  [["delete", "remove", "rm", "rb", "destroy", "detach", "disable", "purge", "revoke", "terminate", "deregister", "disassociate", "deprovision"], Trash2],
  [["get", "show", "describe", "view", "read", "inspect", "check", "validate", "export", "download", "head", "wait", "test"], Eye],
  [["update", "set", "modify", "edit", "change", "patch", "put", "rename", "configure", "tag", "untag", "mv", "move", "sync", "reset", "replace"], Pencil],
  [["start", "run", "invoke", "execute", "exec", "restart", "resume", "deploy", "apply", "reboot", "launch", "login", "connect", "ssh"], Play],
  [["stop", "pause", "cancel", "abort", "deallocate", "logout", "shutdown"], Square],
];

export function commandIcon(name: string, isGroup: boolean): LucideIcon {
  const tokens = words(name);
  if (isGroup) {
    for (const [list, icon] of GROUPS) if (anyOf(tokens, list)) return icon;
    return FolderTree;
  }
  const verb = tokens[0] ?? "";
  for (const [list, icon] of VERBS) if (list.includes(verb)) return icon;
  return Terminal;
}

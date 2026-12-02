import type { LayerId, NodeType, Relationship } from "@/lib/architecture/types";

/**
 * External services recognized from the packages a file imports. Only
 * services that matter to the architecture are listed: databases, auth
 * providers, payments, AI, storage, email. UI and utility libraries are not
 * services and stay out of the map.
 */
export type ExternalService = {
  id: string;
  name: string;
  type: NodeType;
  layer: LayerId;
  relationship: Relationship;
  description: string;
  concepts: string[];
};

type Rule = ExternalService & { match: RegExp };

const db = (id: string, name: string, match: RegExp, description: string, concepts = ["Databases", "SQL"]): Rule => ({
  id,
  name,
  match,
  type: "database",
  layer: "data",
  relationship: "queries",
  description,
  concepts,
});

const service = (
  id: string,
  name: string,
  match: RegExp,
  description: string,
  concepts: string[],
  relationship: Relationship = "integrates",
): Rule => ({ id, name, match, type: "external", layer: "external", relationship, description, concepts });

const RULES: Rule[] = [
  db(
    "ext-supabase",
    "Supabase",
    /^@supabase\/(supabase-js|ssr|auth-helpers-.*)$|^supabase$/,
    "Hosted Postgres database with authentication and storage.",
    ["Databases", "Authentication", "Row Level Security"],
  ),
  db("ext-firebase", "Firebase", /^firebase(-admin)?$|^@firebase\//, "Google's app platform: database, auth and hosting.", [
    "NoSQL databases",
    "Authentication",
  ]),
  db("ext-postgres", "PostgreSQL", /^(pg|postgres|@neondatabase\/serverless|@vercel\/postgres|psycopg2?|psycopg2-binary|asyncpg|github\.com\/lib\/pq|github\.com\/jackc\/pgx.*|org\.postgresql\..*)$/, "Relational database that stores the app's data."),
  db("ext-mysql", "MySQL", /^(mysql2?|pymysql|mysqldb|mysqlclient|com\.mysql\..*|github\.com\/go-sql-driver\/mysql)$/, "Relational database that stores the app's data."),
  db("ext-mongodb", "MongoDB", /^(mongodb|mongoose|pymongo|motor|org\.mongodb\..*|go\.mongodb\.org\/mongo-driver)$/, "Document database that stores the app's data.", [
    "NoSQL databases",
    "Data modeling",
  ]),
  db("ext-sqlite", "SQLite", /^(better-sqlite3|sqlite3|sqlite)$/, "File-based relational database."),
  db("ext-redis", "Redis", /^(redis|ioredis|@upstash\/redis|github\.com\/redis\/go-redis.*)$/, "In-memory store used for caching, sessions or queues.", [
    "Caching",
    "Key-value stores",
  ]),
  service("ext-stripe", "Stripe", /^(stripe|@stripe\/.*)$/, "Payment processing.", ["Payments", "Webhooks"]),
  service("ext-openai", "OpenAI", /^openai$/, "AI model API.", ["AI APIs"]),
  service("ext-anthropic", "Anthropic", /^@anthropic-ai\/sdk$|^anthropic$/, "Claude AI model API.", ["AI APIs"]),
  service("ext-clerk", "Clerk", /^@clerk\//, "Hosted user authentication.", ["Authentication", "Sessions"], "authenticates"),
  service("ext-auth0", "Auth0", /^(@auth0\/.*|auth0)$/, "Hosted user authentication.", ["Authentication", "OAuth"], "authenticates"),
  service("ext-nextauth", "Auth.js", /^(next-auth|@auth\/.*)$/, "Authentication library for sign-in and sessions.", [
    "Authentication",
    "OAuth",
    "Sessions",
  ], "authenticates"),
  service("ext-s3", "AWS S3", /^@aws-sdk\/client-s3$/, "File storage in the cloud.", ["Object storage"]),
  service("ext-aws", "AWS", /^(aws-sdk|@aws-sdk\/.*|boto3|botocore)$/, "Amazon Web Services.", ["Cloud services"]),
  service("ext-cloudinary", "Cloudinary", /^cloudinary$|^next-cloudinary$/, "Image and video hosting.", ["Media storage"]),
  service("ext-email", "Email service", /^(resend|nodemailer|@sendgrid\/mail|postmark|mailgun\.js|@react-email\/.*)$/, "Sends email to users.", [
    "Email delivery",
  ]),
  service("ext-twilio", "Twilio", /^twilio$/, "SMS and phone messaging.", ["Messaging APIs"]),
  service("ext-pusher", "Realtime service", /^(pusher|pusher-js|socket\.io|socket\.io-client|ably)$/, "Pushes live updates to users.", [
    "WebSockets",
    "Realtime",
  ]),
  service("ext-algolia", "Search service", /^(algoliasearch|meilisearch|@elastic\/elasticsearch)$/, "Full-text search.", ["Search indexing"]),
  service("ext-github", "GitHub API", /^(@octokit\/.*|octokit)$/, "GitHub's REST and GraphQL APIs.", ["REST APIs", "OAuth"]),
  service("ext-google", "Google APIs", /^(googleapis|@googleapis\/.*|google-auth-library)$/, "Google's APIs.", ["REST APIs", "OAuth"]),
];

export function externalForPackage(name: string): ExternalService | null {
  const rule = RULES.find((r) => r.match.test(name));
  if (!rule) return null;
  const { match: _match, ...service } = rule;
  return service;
}

/** The database Prisma or Drizzle talk to, from schema files or dependency names. */
export function databaseForOrm(hints: { prismaProvider?: string | null; packages: Set<string> }): ExternalService | null {
  const provider = hints.prismaProvider?.toLowerCase();
  if (provider === "postgresql" || provider === "postgres") return externalForPackage("pg");
  if (provider === "mysql") return externalForPackage("mysql2");
  if (provider === "mongodb") return externalForPackage("mongodb");
  if (provider === "sqlite") return externalForPackage("sqlite3");
  for (const name of ["pg", "postgres", "mysql2", "better-sqlite3", "@neondatabase/serverless", "psycopg", "psycopg2", "psycopg2-binary", "asyncpg", "pymysql", "mysqlclient", "pymongo", "motor"]) {
    if (hints.packages.has(name)) return externalForPackage(name);
  }
  return null;
}

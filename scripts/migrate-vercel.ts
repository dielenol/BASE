export {};

if (process.env.VERCEL_ENV !== "production") {
  console.log("Skipping database migrations outside Vercel production.");
} else {
  const productionDatabaseUrl =
    process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

  if (!productionDatabaseUrl) {
    throw new Error(
      "DATABASE_URL_UNPOOLED or DATABASE_URL is required for production migrations.",
    );
  }

  process.env.DATABASE_URL = productionDatabaseUrl;
  await import("./migrate");
}

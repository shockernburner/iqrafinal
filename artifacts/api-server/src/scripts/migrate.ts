import { pool } from "@workspace/db";
import { runMigrations } from "../db/migrate";

// Applies the SQL migrations to the database in DATABASE_URL without starting
// the server. Run it in the Replit workspace before publishing: Publish makes
// production's schema match the development database, so a table that only
// production has (because the server never started in development) is dropped.
runMigrations()
  .then(() => pool.end())
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

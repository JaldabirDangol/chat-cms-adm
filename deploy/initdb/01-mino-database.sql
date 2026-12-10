-- Runs once, when the PostgreSQL volume is first created (deploy/compose.yaml).
-- Mino keeps its own database next to the platform's `lqz` database.
CREATE DATABASE mino OWNER lqz;

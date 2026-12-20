-- Runs once when the dev Postgres container is first created.
-- Creates a second, empty database used only by the backend tests.
CREATE DATABASE mc_launcher_test;

CREATE TABLE IF NOT EXISTS community_posts (
 id TEXT PRIMARY KEY, category TEXT NOT NULL, nickname TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
 password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS community_comments (
 id TEXT PRIMARY KEY, post_id TEXT NOT NULL, nickname TEXT NOT NULL, body TEXT NOT NULL,
 password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS community_likes (post_id TEXT NOT NULL, voter_key TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(post_id,voter_key));
CREATE TABLE IF NOT EXISTS community_reports (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT '접수');
CREATE INDEX IF NOT EXISTS idx_community_posts_created ON community_posts(hidden,created_at);
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON community_comments(post_id,hidden,created_at);
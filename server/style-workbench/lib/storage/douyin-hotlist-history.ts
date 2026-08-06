import path from "path";
import { promises as fs } from "fs";
import sqlite3Module from "sqlite3";
import type { DouyinHotlistItem, DouyinHotlistResponse, DouyinHotlistSummary } from "../types";
import { libraryRoot } from "./core";

const sqlite3 = sqlite3Module.verbose();
const HISTORY_LIMIT = 120;
let readyPromise: Promise<void> | null = null;

function databasePath() {
  return path.join(libraryRoot(), "douyin-hotlist", "history.db");
}

function openDatabase() {
  return new sqlite3.Database(databasePath());
}

function run(db: any, sql: string, params: unknown[] = []) {
  return new Promise<void>((resolve, reject) => {
    db.run(sql, params, (error: Error | null) => error ? reject(error) : resolve());
  });
}

function all<T>(db: any, sql: string, params: unknown[] = []) {
  return new Promise<T[]>((resolve, reject) => {
    db.all(sql, params, (error: Error | null, rows: T[]) => error ? reject(error) : resolve(rows || []));
  });
}

function get<T>(db: any, sql: string, params: unknown[] = []) {
  return new Promise<T | undefined>((resolve, reject) => {
    db.get(sql, params, (error: Error | null, row: T) => error ? reject(error) : resolve(row));
  });
}

function close(db: any) {
  return new Promise<void>((resolve) => db.close(() => resolve()));
}

async function ensureHistoryDatabase() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    await fs.mkdir(path.dirname(databasePath()), { recursive: true });
    const db = openDatabase();
    try {
      await run(db, "PRAGMA journal_mode = WAL");
      await run(db, `CREATE TABLE IF NOT EXISTS hotlist_collections (
        id TEXT PRIMARY KEY,
        collected_at TEXT NOT NULL,
        window_key TEXT NOT NULL,
        from_date TEXT NOT NULL,
        to_date TEXT NOT NULL,
        account_count INTEGER NOT NULL,
        video_count INTEGER NOT NULL,
        completed_count INTEGER NOT NULL DEFAULT 0,
        failed_count INTEGER NOT NULL DEFAULT 0,
        summary_json TEXT NOT NULL
      )`);
      await run(db, `CREATE TABLE IF NOT EXISTS hotlist_snapshots (
        collection_id TEXT NOT NULL,
        rank INTEGER NOT NULL,
        account_id TEXT NOT NULL,
        account_name TEXT NOT NULL,
        video_id TEXT NOT NULL,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        published_at TEXT,
        views INTEGER NOT NULL DEFAULT 0,
        likes INTEGER NOT NULL DEFAULT 0,
        comments INTEGER NOT NULL DEFAULT 0,
        favorites INTEGER NOT NULL DEFAULT 0,
        shares INTEGER NOT NULL DEFAULT 0,
        heat_score REAL NOT NULL DEFAULT 0,
        item_json TEXT NOT NULL,
        PRIMARY KEY (collection_id, account_id, video_id),
        FOREIGN KEY (collection_id) REFERENCES hotlist_collections(id) ON DELETE CASCADE
      )`);
      await run(db, "CREATE INDEX IF NOT EXISTS idx_hotlist_collections_time ON hotlist_collections(collected_at DESC)");
      await run(db, "CREATE INDEX IF NOT EXISTS idx_hotlist_snapshots_published ON hotlist_snapshots(published_at)");
      await run(db, "CREATE INDEX IF NOT EXISTS idx_hotlist_snapshots_likes ON hotlist_snapshots(likes DESC)");
    } finally {
      await close(db);
    }
  })().catch((error) => {
    readyPromise = null;
    throw error;
  });
  return readyPromise;
}

export async function saveDouyinHotlistHistory(
  snapshot: DouyinHotlistResponse,
  refresh: { completed: number; failed: number }
) {
  await ensureHistoryDatabase();
  const db = openDatabase();
  const collectedAt = new Date().toISOString();
  const id = `hotlist-${collectedAt.replace(/[-:.TZ]/g, "")}`;
  try {
    await run(db, "BEGIN IMMEDIATE");
    await run(db, `INSERT INTO hotlist_collections
      (id, collected_at, window_key, from_date, to_date, account_count, video_count, completed_count, failed_count, summary_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      id,
      collectedAt,
      snapshot.summary.windowKey,
      snapshot.summary.fromDate,
      snapshot.summary.toDate,
      snapshot.summary.accountCount,
      snapshot.items.length,
      refresh.completed,
      refresh.failed,
      JSON.stringify(snapshot.summary)
    ]);
    for (const item of snapshot.items) {
      const stats = item.video.stats;
      await run(db, `INSERT INTO hotlist_snapshots
        (collection_id, rank, account_id, account_name, video_id, title, url, published_at, views, likes, comments, favorites, shares, heat_score, item_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        id,
        item.rank,
        item.account.id,
        item.account.name,
        item.video.id,
        item.video.title,
        item.video.url,
        item.video.publishedAt || null,
        stats.views || 0,
        stats.likes || 0,
        stats.comments || 0,
        stats.favorites || 0,
        stats.shares || 0,
        item.heatScore || 0,
        JSON.stringify(item)
      ]);
    }
    await run(db, "COMMIT");
    return { id, collectedAt, videoCount: snapshot.items.length };
  } catch (error) {
    await run(db, "ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await close(db);
  }
}

export async function listDouyinHotlistHistory(limit = 30) {
  await ensureHistoryDatabase();
  const db = openDatabase();
  try {
    return await all<{
      id: string;
      collected_at: string;
      window_key: string;
      from_date: string;
      to_date: string;
      account_count: number;
      video_count: number;
      completed_count: number;
      failed_count: number;
    }>(db, `SELECT id, collected_at, window_key, from_date, to_date, account_count, video_count, completed_count, failed_count
      FROM hotlist_collections ORDER BY collected_at DESC LIMIT ?`, [Math.max(1, Math.min(limit, HISTORY_LIMIT))]);
  } finally {
    await close(db);
  }
}

export async function getDouyinHotlistHistory(id: string): Promise<DouyinHotlistResponse | null> {
  await ensureHistoryDatabase();
  const db = openDatabase();
  try {
    const collection = await get<{
      id: string;
      collected_at: string;
      summary_json: string;
    }>(db, "SELECT id, collected_at, summary_json FROM hotlist_collections WHERE id = ?", [id]);
    if (!collection) return null;
    const rows = await all<{ item_json: string }>(db,
      "SELECT item_json FROM hotlist_snapshots WHERE collection_id = ? ORDER BY rank ASC",
      [id]
    );
    const items = rows.map((row) => JSON.parse(row.item_json) as DouyinHotlistItem);
    const summary = JSON.parse(collection.summary_json) as DouyinHotlistSummary;
    return {
      root: libraryRoot(),
      accounts: [],
      items,
      summary: {
        ...summary,
        recentVideoCount: items.length,
        lastRefreshedAt: collection.collected_at
      }
    };
  } finally {
    await close(db);
  }
}

export async function getDouyinHotlistBreakouts(minLikes = 100000): Promise<DouyinHotlistResponse> {
  await ensureHistoryDatabase();
  const db = openDatabase();
  try {
    const threshold = Math.max(1, Math.round(Number(minLikes) || 100000));
    const rows = await all<{
      account_id: string;
      video_id: string;
      likes: number;
      item_json: string;
      collected_at: string;
    }>(db, `SELECT s.account_id, s.video_id, s.likes, s.item_json, c.collected_at
      FROM hotlist_snapshots s
      INNER JOIN hotlist_collections c ON c.id = s.collection_id
      WHERE s.likes >= ?
      ORDER BY s.likes DESC, c.collected_at DESC`, [threshold]);

    const unique = new Map<string, { item: DouyinHotlistItem; collectedAt: string }>();
    for (const row of rows) {
      const key = `${row.account_id}:${row.video_id}`;
      if (unique.has(key)) continue;
      unique.set(key, {
        item: JSON.parse(row.item_json) as DouyinHotlistItem,
        collectedAt: row.collected_at
      });
    }

    const values = [...unique.values()];
    const items = values.map(({ item }, index) => ({ ...item, rank: index + 1 }));
    const latestCollectedAt = values.reduce((latest, entry) => entry.collectedAt > latest ? entry.collectedAt : latest, "");
    const accountCount = new Set(items.map((item) => item.account.id)).size;
    const dates = items.map((item) => item.video.publishedAt).filter((value): value is string => Boolean(value)).sort();
    return {
      root: libraryRoot(),
      accounts: [],
      items,
      summary: {
        windowKey: "all-history-breakouts",
        windowLabel: `全部历史 · 点赞 ${Math.round(threshold / 10000)}w+`,
        windowDays: 0,
        fromDate: dates[0] || "",
        toDate: dates[dates.length - 1] || "",
        accountCount,
        staleAccountIds: [],
        totalVideoCount: items.length,
        recentVideoCount: items.length,
        lastRefreshedAt: latestCollectedAt || undefined
      }
    };
  } finally {
    await close(db);
  }
}

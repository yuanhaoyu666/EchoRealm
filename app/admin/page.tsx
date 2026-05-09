import {
  Activity,
  BarChart3,
  BookOpen,
  Clock3,
  Database,
  Gauge,
  Layers3,
  LockKeyhole,
  Medal,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { getAdminStats, hasAdminAccess } from "@/lib/gameStats";
import styles from "./admin.module.css";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams?: Promise<{
    token?: string;
    player?: string;
  }>;
};

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`;
}

function formatSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${rest}`;
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export default async function AdminPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const token = params?.token;
  const selectedPlayer = params?.player;

  if (!hasAdminAccess(token)) {
    return (
      <main className={styles.shell}>
        <section className={styles.lockPanel}>
          <LockKeyhole size={34} />
          <h1>EchoRealm 监控平台</h1>
          <p>输入后台访问令牌后查看对局、玩家、角色库、AI 接口与部署状态。</p>
          <form className={styles.tokenForm}>
            <input name="token" type="password" placeholder="输入 ADMIN_TOKEN" />
            <button type="submit">进入</button>
          </form>
        </section>
      </main>
    );
  }

  const stats = await getAdminStats(selectedPlayer);
  const maxDailyGames = Math.max(1, ...stats.dailyStats.map((item) => item.games));
  const maxCharacterGames = Math.max(1, ...stats.characterStats.map((item) => item.games));
  const today = stats.dailyStats.find((item) => item.date === todayKey());
  const aiConfigured = Boolean(process.env.AI_API_KEY);
  const adminProtected = Boolean(process.env.ADMIN_TOKEN);
  const storageMode = process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT ? "Netlify Blobs" : "本地 JSON";

  const adminHref = (playerName?: string) => {
    const query = new URLSearchParams({ token: token ?? "" });
    if (playerName) query.set("player", playerName);
    return `/admin?${query.toString()}`;
  };

  return (
    <main className={styles.shell}>
      <section className={styles.layout}>
        <header className={styles.header}>
          <div>
            <span className={styles.kicker}>
              <Activity size={16} />
              {stats.selectedPlayerName ? "Player View" : "Live Operations"}
            </span>
            <h1>EchoRealm 监控平台</h1>
            <p>
              {stats.selectedPlayerName ? `当前玩家：${stats.selectedPlayerName}` : "全局玩家与角色库数据"}
              {" · "}
              更新时间 {formatDateTime(stats.generatedAt)}
            </p>
          </div>
          <div className={styles.headerActions}>
            {stats.selectedPlayerName && (
              <Link className={styles.gameLink} href={adminHref()}>
                查看全局
              </Link>
            )}
            <Link className={styles.gameLink} href="/">
              返回游戏
            </Link>
          </div>
        </header>

        <section className={styles.metricGrid} aria-label="核心指标">
          <div className={styles.metric}>
            <UsersRound size={20} />
            <span>总对局</span>
            <strong>{stats.totalGames}</strong>
          </div>
          <div className={styles.metric}>
            <Trophy size={20} />
            <span>胜率</span>
            <strong>{formatPercent(stats.winRate)}</strong>
          </div>
          <div className={styles.metric}>
            <Gauge size={20} />
            <span>平均得分</span>
            <strong>{stats.averageScore}</strong>
          </div>
          <div className={styles.metric}>
            <Clock3 size={20} />
            <span>今日对局</span>
            <strong>{today?.games ?? 0}</strong>
          </div>
        </section>

        <section className={styles.twoColumn}>
          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <ShieldCheck size={18} />
              <h2>运行状态</h2>
            </div>
            <div className={styles.catalogGrid}>
              <div>
                <span>AI 接口</span>
                <strong>{aiConfigured ? "已配置" : "缺失"}</strong>
              </div>
              <div>
                <span>AI 模型</span>
                <strong>{process.env.AI_MODEL || "默认"}</strong>
              </div>
              <div>
                <span>统计存储</span>
                <strong>{storageMode}</strong>
              </div>
              <div>
                <span>后台令牌</span>
                <strong>{adminProtected ? "已启用" : "默认"}</strong>
              </div>
              <div>
                <span>聊天室</span>
                <strong>测试版</strong>
              </div>
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <Database size={18} />
              <h2>角色库概览</h2>
            </div>
            <div className={styles.catalogGrid}>
              <div>
                <span>角色总数</span>
                <strong>{stats.catalogStats.totalCharacters}</strong>
              </div>
              <div>
                <span>作品分类</span>
                <strong>{stats.catalogStats.totalSources}</strong>
              </div>
              {stats.catalogStats.difficultyPools.map((item) => (
                <div key={item.difficulty}>
                  <span>{item.label}池</span>
                  <strong>{item.characterCount}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.twoColumn}>
          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <Layers3 size={18} />
              <h2>大型作品池</h2>
            </div>
            <div className={styles.sourceList}>
              {stats.catalogStats.largestSources.map((item) => (
                <div className={styles.sourceRow} key={item.source}>
                  <strong>
                    <span className={styles.sourceIcon}>{item.icon}</span>
                    {item.source}
                  </strong>
                  <span>{item.count} 位</span>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <Medal size={18} />
              <h2>难度表现</h2>
            </div>
            <div className={styles.difficultyList}>
              {stats.difficultyStats.map((item) => (
                <div className={styles.difficultyRow} key={item.difficulty}>
                  <div>
                    <strong>{item.label}</strong>
                    <span>
                      {item.characterCount} 位角色 · {item.games} 局 / {item.wins} 胜
                    </span>
                  </div>
                  <b>{formatPercent(item.winRate)}</b>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelTitle}>
            <UsersRound size={18} />
            <h2>玩家数据</h2>
          </div>
          <div className={styles.playerList}>
            {stats.playerStats.length === 0 ? (
              <p className={styles.empty}>暂无玩家数据</p>
            ) : (
              stats.playerStats.map((player) => (
                <Link
                  className={`${styles.playerRow} ${
                    player.playerName === stats.selectedPlayerName ? styles.selectedPlayer : ""
                  }`}
                  href={adminHref(player.playerName)}
                  key={player.playerName}
                >
                  <strong>{player.playerName}</strong>
                  <span>{player.games} 局</span>
                  <span>{formatPercent(player.winRate)}</span>
                  <span>{player.averageScore} 分</span>
                  <span>{formatSeconds(player.averageElapsedSeconds)}</span>
                  <small>{player.favoriteCharacter || "暂无高频角色"}</small>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className={styles.twoColumn}>
          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <BarChart3 size={18} />
              <h2>近 14 日对局</h2>
            </div>
            <div className={styles.dailyChart}>
              {stats.dailyStats.length === 0 ? (
                <p className={styles.empty}>暂无结算数据</p>
              ) : (
                stats.dailyStats.map((item) => (
                  <div className={styles.dayColumn} key={item.date}>
                    <span style={{ height: `${Math.max(8, (item.games / maxDailyGames) * 100)}%` }} />
                    <small>{item.date.slice(5)}</small>
                    <strong>{item.games}</strong>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <Sparkles size={18} />
              <h2>当前版本重点</h2>
            </div>
            <div className={styles.difficultyList}>
              <div className={styles.difficultyRow}>
                <div>
                  <strong>猜角色</strong>
                  <span>全角色池随机 / 指定作品随机 / 三档难度 / 10 次提问</span>
                </div>
              </div>
              <div className={styles.difficultyRow}>
                <div>
                  <strong>聊天室（测试版）</strong>
                  <span>单人、多角色、跨作品、@ 指定角色、保存并继续聊天</span>
                </div>
              </div>
              <div className={styles.difficultyRow}>
                <div>
                  <strong>图鉴</strong>
                  <span>按作品浏览、搜索、角色介绍、猜中角色高光</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.twoColumnWide}>
          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <Search size={18} />
              <h2>被猜角色排行</h2>
            </div>
            <div className={styles.rankList}>
              {stats.characterStats.length === 0 ? (
                <p className={styles.empty}>暂无角色数据</p>
              ) : (
                stats.characterStats.map((item, index) => (
                  <div className={styles.rankRow} key={item.characterId}>
                    <span className={styles.rankNo}>{index + 1}</span>
                    <div>
                      <strong>{item.name}</strong>
                      <small>{item.source}</small>
                    </div>
                    <div className={styles.rankBar}>
                      <span style={{ width: `${(item.games / maxCharacterGames) * 100}%` }} />
                    </div>
                    <b>{item.games} 局</b>
                    <em>{formatPercent(item.winRate)}</em>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelTitle}>
              <BookOpen size={18} />
              <h2>作品表现</h2>
            </div>
            <div className={styles.sourceList}>
              {stats.sourceStats.length === 0 ? (
                <p className={styles.empty}>暂无作品对局数据</p>
              ) : (
                stats.sourceStats.map((item) => (
                  <div className={styles.sourceRow} key={item.source}>
                    <strong>{item.source}</strong>
                    <span>{item.characterCount} 位</span>
                    <span>{item.games} 局</span>
                    <b>{formatPercent(item.winRate)}</b>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelTitle}>
            <Activity size={18} />
            <h2>最近对局</h2>
          </div>
          <div className={styles.table}>
            <div className={styles.tableHead}>
              <span>时间</span>
              <span>玩家</span>
              <span>角色</span>
              <span>作品</span>
              <span>难度</span>
              <span>结果</span>
              <span>提问</span>
              <span>用时</span>
              <span>得分</span>
            </div>
            {stats.recentGames.length === 0 ? (
              <p className={styles.empty}>玩家完成一局后会出现在这里。</p>
            ) : (
              stats.recentGames.map((game) => (
                <div className={styles.tableRow} key={game.id}>
                  <span>{formatDateTime(game.createdAt)}</span>
                  <strong>{game.playerName}</strong>
                  <strong>{game.characterName}</strong>
                  <span>{game.source}</span>
                  <span>{game.difficultyLabel}</span>
                  <b className={game.correct ? styles.win : styles.loss}>
                    {game.correct ? "胜利" : "失败"}
                  </b>
                  <span>{game.questionsAsked} / {game.maxQuestions}</span>
                  <span>{formatSeconds(game.elapsedSeconds)}</span>
                  <span>{game.score}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </section>
    </main>
  );
}

<template>
  <div class="idea-board">
    <div class="module-page-header">
      <div class="module-page-title">
        <span class="module-page-icon">💡</span>
        <div class="module-page-copy">
          <div class="module-page-kicker">IDEA BOARD</div>
          <h2>创意看板</h2>
        </div>
      </div>
      <div class="module-page-actions">
        <button
          v-if="boardView === 'plaza'"
          type="button"
          class="edit-mode-toggle"
          :class="{ active: editMode }"
          @click="editMode = !editMode"
        >
          {{ editMode ? '完成编辑' : '编辑模式' }}
        </button>
        <span class="module-page-pill">{{ ideas.length }} 条创意</span>
        <span class="module-page-pill">{{ uniqueUsers }} 位成员</span>
      </div>
    </div>
    <div class="idea-board-toolbar">
      <div v-if="currentTask" class="my-weekly-reminder" :class="{ done: currentTask.completed }">
        <span class="weekly-reminder-icon">{{ currentTask.completed ? '✓' : '!' }}</span>
        <div class="weekly-reminder-copy">
          <strong>我的本周选题</strong>
          <span>在创意广场正常提交，自动计入进度</span>
        </div>
        <div class="weekly-reminder-progress">
          <div class="weekly-reminder-count">
            <b>{{ currentTask.submitted_count }}</b><span>/{{ currentTask.quota }}</span>
          </div>
          <div class="task-progress-track">
            <span :style="{ width: Math.min(100, currentTask.submitted_count / currentTask.quota * 100) + '%' }"></span>
          </div>
        </div>
        <span class="weekly-reminder-state">
          {{ currentTask.completed ? '本周已完成' : `还差 ${Math.max(0, currentTask.quota - currentTask.submitted_count)} 条` }}
        </span>
      </div>
      <div class="view-switcher" aria-label="创意看板视图">
        <button :class="{ active: boardView === 'plaza' }" @click="boardView = 'plaza'">创意广场</button>
        <button :class="{ active: boardView === 'progress' }" @click="boardView = 'progress'">全员进度</button>
        <button :class="{ active: boardView === 'ranking' }" @click="boardView = 'ranking'">周榜历史</button>
      </div>
      <div v-if="boardView === 'plaza'" class="board-tools">
        <div class="idea-category-switch" :class="'is-' + activeCategory" aria-label="创意分类">
          <button type="button" :class="{ active: activeCategory === 'game' }" @click="activeCategory = 'game'">游戏</button>
          <button type="button" :class="{ active: activeCategory === 'digital' }" @click="activeCategory = 'digital'">数码</button>
        </div>
        <div class="filter-tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
          >{{ tab.label }}</button>
        </div>
      </div>
    </div>
    <div v-if="boardView === 'plaza'" class="board-layout">
      <!-- 左侧：上传面板 -->
      <div class="upload-panel">
        <div class="panel-title">📋 添加素材</div>

        <div class="input-group">
          <label>素材链接</label>
          <textarea
            class="inp"
            v-model="inputUrl"
            rows="5"
            placeholder="粘贴抖音、B站视频或普通网页链接，带说明文字也可以"
          ></textarea>
          <div class="input-hint">支持一次粘贴多条视频/网页链接；只保存 AI 整理后的卡片，不展示原文。</div>
        </div>

        <div class="input-group">
          <label>备注（选填）</label>
          <textarea
            class="inp"
            v-model="inputNote"
            rows="3"
            placeholder="简单描述这个素材给你的启发..."
          ></textarea>
        </div>

        <div v-if="parseError" class="parse-error">{{ parseError }}</div>
        <div v-if="parsing && parseProgress.total" class="parse-progress">
          正在处理 {{ parseProgress.done + 1 > parseProgress.total ? parseProgress.total : parseProgress.done + 1 }}/{{ parseProgress.total }}
          <span v-if="parseProgress.failed">，失败 {{ parseProgress.failed }}</span>
        </div>

        <button class="btn btn-primary" @click="doParse" :disabled="parsing || !inputUrl.trim()">
          <span v-if="parsing" class="spinner-sm"></span>
          <span v-else>解析并保存</span>
        </button>

        <div class="divider"></div>

        <div class="stats">
          当前共 <span class="stat-num">{{ ideas.length }}</span> 条创意 ·
          来自 <span class="stat-num">{{ uniqueUsers }}</span> 位成员
        </div>

        <div class="panel-tip">
          💡 视频先转写，网页先读正文，再由 AI 粗筛并生成精简便签
        </div>
      </div>

      <!-- 右侧：便签墙 -->
      <div class="board-area">
        <!-- 解析中状态 -->
        <div v-if="parsing" class="parsing-badge">
          <div class="spinner-sm"></div>
          正在批量整理素材 {{ parseProgress.done }}/{{ parseProgress.total }}
        </div>

        <!-- 空状态 -->
        <div v-if="filteredIdeas.length === 0 && !parsing" class="empty-state">
          <div class="empty-icon">💡</div>
          <h3>还没有创意</h3>
          <p>粘贴视频或网页链接，开始收集灵感</p>
        </div>

        <!-- 便签网格 -->
        <Transition v-else name="idea-category-fade" mode="out-in">
          <div :key="activeCategory + ':' + activeTab" class="card-grid">
          <div
            v-for="idea in filteredIdeas"
            :key="idea.id"
            class="card"
            :class="{ 'edit-mode-card': editMode && canEditIdea(idea), 'needs-review': needsManualReview(idea) }"
            @click="recordClick(idea)"
            @contextmenu="openCommentMenu(idea, $event)"
          >
            <div class="card-header">
              <div class="card-user">
                <div class="card-avatar">{{ getAvatar(idea.display_user_name || idea.user_name) }}</div>
                <div class="card-user-info">
                  <div class="card-user-name">
                    {{ idea.display_user_name || idea.user_name }}
                    <span v-if="idea.is_mine && idea.entry_type === 'weekly'" class="mine-mark">我的</span>
                  </div>
                  <div class="card-time">{{ formatTime(idea.created_at) }}</div>
                </div>
              </div>
              <div v-if="canEditIdea(idea)" class="card-actions">
                <button class="card-action" @click.stop="openEditIdea(idea)" title="编辑">编辑</button>
                <button class="card-action danger" @click.stop="deleteIdea(idea.id)" title="删除">删除</button>
              </div>
            </div>

            <button
              type="button"
              class="favorite-button"
              :class="{ active: idea.is_favorited }"
              :disabled="isSavingFavorite(idea.id) || (idea.entry_type === 'weekly' && idea.is_mine)"
              :title="idea.entry_type === 'weekly'
                ? (idea.is_mine ? '不能给自己的周任务选题点赞' : idea.is_favorited ? '取消点赞' : '给这条选题点赞')
                : (idea.is_favorited ? '取消收藏' : '收藏这个创意')"
              @click.stop="toggleFavorite(idea)"
            >
              <span class="favorite-icon">{{ idea.entry_type === 'weekly' ? '👍' : idea.is_favorited ? '♥' : '♡' }}</span>
              <span>{{ idea.favorite_count || 0 }}</span>
            </button>

            <div class="card-meta-row">
              <div class="card-platform">{{ platformLabel(idea.platform) }}</div>
              <div v-if="idea.entry_type === 'weekly'" class="tier-badge" :class="'tier-' + idea.tier">{{ idea.tier }}</div>
              <div v-if="idea.target_account" class="target-account">{{ idea.target_account }}</div>
              <div class="card-clicks" :title="'这个创意被点击了 ' + (idea.click_count || 0) + ' 次'">
                点击 {{ idea.click_count || 0 }}
              </div>
            </div>

            <div v-if="idea.entry_type === 'weekly' && idea.is_locked" class="locked-likes">
              封榜 {{ idea.locked_like_count || 0 }} 赞 · 当前 {{ idea.current_like_count || 0 }} 赞
            </div>

            <div v-if="idea.video_title" class="card-title">{{ idea.video_title }}</div>

            <div v-if="needsManualReview(idea)" class="manual-review-badge">待人工整理</div>
            <div v-if="idea.summary" class="card-summary">{{ cardSummaryText(idea) }}</div>

            <div v-if="idea.note" class="card-note">📝 {{ idea.note }}</div>

            <div v-if="idea.tags && idea.tags.length" class="card-tags">
              <span v-for="tag in idea.tags" v-show="tag !== '待人工整理'" :key="tag" class="card-tag">{{ tag }}</span>
            </div>

            <a v-if="idea.video_url && idea.video_url.startsWith('http')" class="card-link" :href="idea.video_url" target="_blank" rel="noopener" @click.stop="recordClick(idea)">
              🔗 打开原始素材 →
            </a>

            <div v-if="idea.comments && idea.comments.length" class="comment-cloud" aria-label="创意评价">
              <div
                v-for="(comment, index) in idea.comments"
                :key="comment.id"
                class="comment-bubble"
                :style="commentBubbleStyle(index)"
              >
                <span class="comment-text">{{ comment.text }}</span>
                <span class="comment-meta">{{ comment.user_name }} · {{ formatTime(comment.created_at) }}</span>
                <button
                  v-if="canDeleteComment(comment)"
                  type="button"
                  class="comment-delete"
                  title="删除评价"
                  @click.stop="removeIdeaComment(comment)"
                >×</button>
              </div>
            </div>

            <div class="comment-composer">
              <input
                v-model="commentDrafts[idea.id]"
                class="comment-input"
                type="text"
                maxlength="80"
                placeholder="评价一下：适合谁做？亮点/风险是什么？"
                @keyup.enter="submitIdeaComment(idea)"
                @click.stop
              />
              <button
                type="button"
                class="comment-submit"
                :disabled="isSavingComment(idea.id) || !String(commentDrafts[idea.id] || '').trim()"
                @click.stop="submitIdeaComment(idea)"
              >
                {{ isSavingComment(idea.id) ? '贴中' : '评价' }}
              </button>
            </div>
          </div>
          </div>
        </Transition>
      </div>
    </div>

    <div v-else-if="boardView === 'progress'" class="weekly-page">
      <div class="weekly-toolbar">
        <div>
          <h3>{{ selectedProgressWeek === weeklyOverview?.current_week ? '全员本周进度' : `${selectedProgressWeek} 历史进度` }}</h3>
          <p>{{ selectedProgressWeek === weeklyOverview?.current_week ? '每位负责人共 5 条，名下多个账号合并为一个任务。' : '历史周已锁定，可直接查看当周未完成的负责人。' }}</p>
        </div>
        <select v-model="selectedProgressWeek" class="week-select" @change="changeProgressWeek">
          <option v-for="week in weeklyOverview?.weeks || []" :key="week" :value="week">
            {{ week }}{{ week === weeklyOverview?.current_week ? '（本周实时）' : '（已封榜）' }}
          </option>
        </select>
        <div class="roster-state" :class="'state-' + (weeklyOverview?.roster?.sync_status || 'never')">
          <span>{{ weeklyOverview?.roster?.sync_status === 'synced' ? '名单已同步' : '名单未同步，沿用最近快照' }}</span>
          <button v-if="isAdminUser" :disabled="syncingRoster" @click="syncRoster">{{ syncingRoster ? '同步中…' : '同步负责人名单' }}</button>
        </div>
      </div>
      <div v-if="isAdminUser && weeklyProgress?.unmatched_owners?.length" class="binding-alert">
        待绑定登录账号：{{ weeklyProgress.unmatched_owners.join('、') }}
      </div>
      <div class="progress-grid">
        <article v-for="task in weeklyProgress?.tasks || []" :key="task.owner_name" class="progress-card" :class="{ done: task.completed }">
          <div class="progress-card-head"><strong>{{ task.owner_name }}</strong><span>{{ task.submitted_count }}/{{ task.quota }}</span></div>
          <div class="task-progress-track"><span :style="{ width: Math.min(100, task.submitted_count / task.quota * 100) + '%' }"></span></div>
          <div class="progress-card-foot">
            <span>{{ task.completed ? '已完成' : task.status === 'incomplete' ? '未完成（已锁定）' : '进行中' }}</span>
            <span v-if="task.extra_count">超额 +{{ task.extra_count }}</span>
          </div>
        </article>
      </div>
    </div>

    <div v-else class="weekly-page ranking-page">
      <div class="weekly-toolbar">
        <div><h3>{{ selectedWeek === weeklyOverview?.current_week ? '本周实时周榜' : `${selectedWeek} 历史周榜` }}</h3><p>{{ selectedWeek === weeklyOverview?.current_week ? '按全部周任务选题获赞总和排名，前三名为本周优秀。' : '历史周榜已在周结束时封榜，排名与获赞快照不再变化。' }}</p></div>
        <select v-model="selectedWeek" class="week-select" @change="changeLeaderboardWeek">
          <option v-for="week in weeklyOverview?.weeks || []" :key="week" :value="week">
            {{ week }}{{ week === weeklyOverview?.current_week ? '（本周实时）' : '（已封榜）' }}
          </option>
        </select>
      </div>
      <div class="podium">
        <article v-for="rank in [2, 1, 3]" :key="rank" class="podium-card" :class="'place-' + rank">
          <template v-if="weeklyLeaderboard[rank - 1]">
            <span class="podium-medal">{{ rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉' }}</span>
            <strong>{{ weeklyLeaderboard[rank - 1].owner_name }}</strong>
            <b>{{ weeklyLeaderboard[rank - 1].total_likes }} 赞</b>
            <small>{{ weeklyLeaderboard[rank - 1].submission_count }} 条选题</small>
          </template>
        </article>
      </div>
      <div class="ranking-table-wrap">
        <table class="ranking-table">
          <thead><tr><th>排名</th><th>负责人</th><th>总赞</th><th>夯</th><th>顶级</th><th>人上人</th><th>NPC</th><th>提交</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="row in weeklyLeaderboard" :key="row.owner_name">
              <td>#{{ row.rank }}</td>
              <td><strong>{{ row.owner_name }}</strong><span v-if="row.excellent" class="excellent">本周优秀</span></td>
              <td>{{ row.total_likes }}</td><td>{{ row.tier_hang }}</td><td>{{ row.tier_top }}</td><td>{{ row.tier_human }}</td><td>{{ row.tier_npc }}</td>
              <td>{{ row.submission_count }}</td><td>{{ row.completed ? '已完成' : '未满 5 条' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-if="commentMenu.open" class="comment-menu-mask" @click="closeCommentMenu">
      <div
        class="comment-menu"
        :style="{ left: commentMenu.x + 'px', top: commentMenu.y + 'px' }"
        @click.stop
      >
        <div class="comment-menu-title">给这条创意贴一句评价</div>
        <div class="comment-menu-subtitle">{{ commentMenu.idea?.video_title || '未命名创意' }}</div>
        <input
          v-if="commentMenu.idea"
          v-model="commentDrafts[commentMenu.idea.id]"
          class="comment-input"
          type="text"
          maxlength="80"
          autofocus
          placeholder="比如：这个选题适合最翁"
          @keyup.enter="submitIdeaComment(commentMenu.idea)"
          @keyup.esc="closeCommentMenu"
        />
        <div class="comment-menu-actions">
          <button type="button" class="comment-menu-cancel" @click="closeCommentMenu">取消</button>
          <button
            v-if="commentMenu.idea"
            type="button"
            class="comment-submit"
            :disabled="isSavingComment(commentMenu.idea.id) || !String(commentDrafts[commentMenu.idea.id] || '').trim()"
            @click="submitIdeaComment(commentMenu.idea)"
          >
            {{ isSavingComment(commentMenu.idea.id) ? '贴中' : '贴上去' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="editingIdea" class="edit-mask" @click.self="closeEditIdea">
      <div class="edit-dialog">
        <div class="edit-head">
          <strong>编辑创意</strong>
          <button type="button" class="edit-close" @click="closeEditIdea">×</button>
        </div>
        <div class="edit-grid">
          <label>
            <span>平台</span>
            <select v-model="editForm.platform" class="inp">
              <option value="douyin">抖音</option>
              <option value="bilibili">B站</option>
              <option value="web">网页</option>
              <option value="hot">热点</option>
            </select>
          </label>
          <label>
            <span>分类</span>
            <select v-model="editForm.category" class="inp">
              <option value="game">游戏</option>
              <option value="digital">数码</option>
            </select>
          </label>
          <label>
            <span>素材链接</span>
            <input v-model="editForm.video_url" class="inp" type="text" />
          </label>
          <label>
            <span>标题</span>
            <input v-model="editForm.video_title" class="inp" type="text" />
          </label>
          <label>
            <span>标签</span>
            <input v-model="editForm.tagsText" class="inp" type="text" placeholder="用逗号分隔" />
          </label>
          <label class="wide">
            <span>摘要</span>
            <textarea v-model="editForm.summary" class="inp" rows="4"></textarea>
          </label>
          <label class="wide">
            <span>备注</span>
            <textarea v-model="editForm.note" class="inp" rows="3"></textarea>
          </label>
        </div>
        <div class="edit-footer">
          <button type="button" class="btn btn-secondary" @click="closeEditIdea">取消</button>
          <button type="button" class="btn btn-primary" :disabled="savingEdit" @click="saveIdeaEdit">
            {{ savingEdit ? '保存中...' : '保存' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useIdeaBoard } from './ideas/useIdeaBoard'

const editMode = ref(false)

const {
  activeTab,
  activeCategory,
  boardView,
  canEditIdea,
  canDeleteComment,
  closeEditIdea,
  closeCommentMenu,
  commentBubbleStyle,
  commentDrafts,
  commentMenu,
  currentUser,
  currentTask,
  changeLeaderboardWeek,
  changeProgressWeek,
  deleteIdea,
  doParse,
  editForm,
  editingIdea,
  filteredIdeas,
  formatTime,
  getAvatar,
  platformLabel,
  ideas,
  isAdminUser,
  inputNote,
  inputUrl,
  selectedWeek,
  selectedProgressWeek,
  parseError,
  parseProgress,
  parsing,
  removeIdeaComment,
  saveIdeaEdit,
  savingEdit,
  syncRoster,
  syncingRoster,
  submitIdeaComment,
  isSavingComment,
  isSavingFavorite,
  cardSummaryText,
  needsManualReview,
  openEditIdea,
  openCommentMenu,
  recordClick,
  toggleFavorite,
  tabs,
  uniqueUsers,
  weeklyLeaderboard,
  weeklyOverview,
  weeklyProgress
} = useIdeaBoard()
</script>

<style scoped>
.idea-board {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.edit-mode-toggle {
  height: 30px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--accent-purple, #7b2fff) 28%, var(--border-color, #dce3eb));
  border-radius: 9px;
  color: var(--text-secondary, #475467);
  background: var(--bg-secondary, #fff);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color .18s, color .18s, background .18s, box-shadow .18s;
}
.edit-mode-toggle:hover {
  color: var(--accent-purple, #7b2fff);
  border-color: var(--accent-purple, #7b2fff);
}
.edit-mode-toggle.active {
  color: #fff;
  border-color: var(--accent-purple, #7b2fff);
  background: linear-gradient(135deg, var(--accent-purple, #7b2fff), color-mix(in srgb, var(--accent-purple, #7b2fff) 72%, #4f8cff));
  box-shadow: 0 7px 18px color-mix(in srgb, var(--accent-purple, #7b2fff) 22%, transparent);
}

.idea-board-toolbar {
  display: grid;
  grid-template-columns: minmax(340px, 1fr) auto minmax(410px, 1fr);
  align-items: center;
  gap: 16px;
  margin: -8px 0 10px;
}

.view-switcher {
  grid-column: 2;
  display: flex;
  gap: 8px;
  margin: 0;
  transform: translateY(-18px);
  padding: 5px;
  width: fit-content;
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 14px;
  background: color-mix(in srgb, var(--bg-secondary, #fff) 88%, var(--accent-purple, #7b2fff) 4%);
}
.view-switcher button {
  white-space: nowrap;
  border: 0;
  border-radius: 10px;
  padding: 9px 15px;
  color: var(--text-muted, #667085);
  background: transparent;
  cursor: pointer;
  font-weight: 700;
}
.view-switcher button.active {
  color: #fff;
  background: linear-gradient(135deg, var(--accent-purple, #7b2fff), #5d5fef);
  box-shadow: 0 8px 18px rgba(93, 95, 239, .2);
}

.my-weekly-reminder {
  grid-column: 1;
  justify-self: start;
  width: min(100%, 430px);
  min-height: 54px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 12px;
  border: 1px solid rgba(245, 158, 11, .42);
  border-radius: 14px;
  color: var(--text-primary, #1f2937);
  background: linear-gradient(135deg, rgba(255, 247, 237, .98), rgba(254, 243, 199, .82));
  box-shadow: 0 8px 22px rgba(245, 158, 11, .13);
}
.my-weekly-reminder.done {
  border-color: rgba(16, 185, 129, .36);
  background: linear-gradient(135deg, rgba(236, 253, 245, .98), rgba(209, 250, 229, .78));
  box-shadow: 0 8px 22px rgba(16, 185, 129, .11);
}
.weekly-reminder-icon {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  color: #fff;
  background: #f59e0b;
  font-size: 16px;
  font-weight: 900;
}
.my-weekly-reminder.done .weekly-reminder-icon { background: #10b981; }
.weekly-reminder-copy {
  min-width: 0;
  display: grid;
  gap: 2px;
}
.weekly-reminder-copy strong { font-size: 13px; line-height: 1.2; }
.weekly-reminder-copy span {
  overflow: hidden;
  color: var(--text-muted, #667085);
  font-size: 10px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.weekly-reminder-progress {
  width: 72px;
  flex: 0 0 72px;
}
.weekly-reminder-count {
  display: flex;
  align-items: baseline;
  justify-content: center;
  color: #b45309;
}
.weekly-reminder-count b { font-size: 21px; line-height: 1; }
.weekly-reminder-count span { font-size: 11px; font-weight: 700; }
.my-weekly-reminder.done .weekly-reminder-count { color: #047857; }
.weekly-reminder-progress .task-progress-track {
  height: 5px;
  margin: 4px 0 0;
}
.weekly-reminder-state {
  flex: 0 0 auto;
  padding: 4px 8px;
  border-radius: 999px;
  color: #92400e;
  background: rgba(245, 158, 11, .14);
  font-size: 10px;
  font-weight: 800;
}
.my-weekly-reminder.done .weekly-reminder-state {
  color: #047857;
  background: rgba(16, 185, 129, .13);
}

.board-tools {
  grid-column: 3;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 14px;
  min-width: 0;
}

.board-layout {
  display: flex;
  gap: 20px;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* ── 上传面板 ── */
.upload-panel {
  width: 300px;
  flex-shrink: 0;
  background: var(--bg-secondary, #111827);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 12px;
  padding: 20px;
  height: fit-content;
  overflow-y: auto;
  box-shadow: var(--shadow);
}

.progress-card-head,
.progress-card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.task-progress-track {
  height: 7px;
  margin: 9px 0;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--border-color, #374151) 70%, transparent);
}
.task-progress-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent-purple, #7b2fff), var(--accent-cyan, #00f5d4));
}
.panel-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--accent-cyan, #00f5d4);
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.input-group { margin-bottom: 12px; }
.input-group label {
  display: block;
  font-size: 12px;
  color: var(--text-muted, #9ca3af);
  margin-bottom: 6px;
}
.input-hint { font-size: 11px; color: var(--text-muted, #6b7280); margin-top: 4px; }

.divider { height: 1px; background: var(--border-color, #1f2937); margin: 16px 0; }

.stats { font-size: 12px; color: var(--text-muted, #6b7280); }
.stat-num { color: var(--accent-cyan, #00f5d4); font-weight: 600; }

.panel-tip {
  margin-top: 12px;
  font-size: 11px;
  color: var(--text-muted, #6b7280);
  background: var(--bg-tertiary, #1f2937);
  border-radius: 8px;
  padding: 10px;
  line-height: 1.6;
}

.parse-error {
  font-size: 12px;
  color: var(--danger-text, #ef4444);
  background: var(--danger-bg, rgba(239, 68, 68, 0.1));
  border-radius: 6px;
  padding: 8px 10px;
  margin-bottom: 10px;
}

.parse-progress {
  font-size: 12px;
  color: var(--accent-cyan, #00f5d4);
  background: var(--accent-soft, rgba(0, 245, 212, 0.08));
  border-radius: 6px;
  padding: 8px 10px;
  margin-bottom: 10px;
}

/* ── 便签墙 ── */
.board-area {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.idea-category-switch {
  position: relative;
  display: inline-grid;
  grid-template-columns: repeat(2, 1fr);
  align-items: center;
  width: 126px;
  height: 32px;
  padding: 3px;
  overflow: hidden;
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 10px;
  background: var(--bg-secondary, #fff);
  box-shadow: 0 2px 7px color-mix(in srgb, var(--text-primary, #1f2937) 6%, transparent);
}
.idea-category-switch::before {
  position: absolute;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  border-radius: 7px;
  background: var(--accent-purple, #7b2fff);
  box-shadow: 0 3px 8px color-mix(in srgb, var(--accent-purple, #7b2fff) 28%, transparent);
  content: '';
  transition: transform .24s cubic-bezier(.2, .85, .3, 1), background .2s ease;
}
.idea-category-switch.is-digital::before {
  transform: translateX(100%);
  background: #2563eb;
}
.idea-category-switch button {
  position: relative;
  z-index: 1;
  min-width: 0;
  border: 0;
  color: var(--text-muted, #667085);
  background: transparent;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: color .18s ease, transform .18s ease;
}
.idea-category-switch button:hover { transform: translateY(-1px); }
.idea-category-switch button.active { color: #fff; }

.idea-category-fade-enter-active,
.idea-category-fade-leave-active {
  transition: opacity .2s ease, transform .2s ease;
}
.idea-category-fade-enter-from { opacity: 0; transform: translateY(8px); }
.idea-category-fade-leave-to { opacity: 0; transform: translateY(-5px); }
.idea-category-fade-enter-to,
.idea-category-fade-leave-from { opacity: 1; transform: translateY(0); }

@media (prefers-reduced-motion: reduce) {
  .idea-category-switch::before,
  .idea-category-switch button,
  .idea-category-fade-enter-active,
  .idea-category-fade-leave-active { transition: none; }
}

.filter-tabs { display: flex; gap: 8px; }
.filter-tabs button {
  padding: 6px 14px;
  border: 1px solid var(--border-color, #374151);
  background: transparent;
  color: var(--text-muted, #9ca3af);
  border-radius: 20px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.filter-tabs button.active {
  background: var(--accent-purple, #7b2fff);
  color: #fff;
  border-color: var(--accent-purple, #7b2fff);
}

.parsing-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.1);
  padding: 8px 16px;
  border-radius: 20px;
  margin-bottom: 16px;
}

/* ── 卡片网格 ── */
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.card {
  background: var(--bg-secondary, #111827);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 12px;
  padding: 16px;
  position: relative;
  box-shadow: var(--shadow);
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
}
.card:hover {
  border-color: var(--accent-purple, #7b2fff);
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
.card:hover .card-actions { opacity: 1; }
.card.edit-mode-card {
  border-color: color-mix(in srgb, var(--accent-purple, #7b2fff) 62%, var(--border-color, #1f2937));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent-purple, #7b2fff) 12%, transparent), var(--shadow);
}
.card.edit-mode-card .card-actions {
  opacity: 1;
}
.card.needs-review {
  border-style: dashed;
  border-color: color-mix(in srgb, #f59e0b 55%, var(--border-color, #1f2937));
}

.favorite-button {
  position: absolute;
  top: 48px;
  right: 14px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 42px;
  height: 26px;
  justify-content: center;
  border: 1px solid color-mix(in srgb, var(--accent-purple, #7b2fff) 20%, var(--border-color, #374151));
  border-radius: 999px;
  color: color-mix(in srgb, var(--text-muted, #9ca3af) 86%, #fff);
  background:
    radial-gradient(circle at 32% 18%, rgba(255,255,255,0.08), transparent 32%),
    color-mix(in srgb, var(--bg-tertiary, #1f2937) 90%, transparent);
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  transition: transform 0.18s, border-color 0.18s, color 0.18s, background 0.18s;
}

.favorite-button:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, #b8924b 48%, var(--accent-purple, #7b2fff));
  color: #c6a86b;
}

.favorite-button.active {
  border-color: color-mix(in srgb, #b8924b 38%, var(--border-color, #374151));
  color: #d7bd82;
  background:
    radial-gradient(circle at 28% 18%, rgba(255,255,255,0.1), transparent 28%),
    linear-gradient(135deg, rgba(184,146,75,0.15), rgba(123,47,255,0.08)),
    color-mix(in srgb, var(--bg-tertiary, #1f2937) 84%, transparent);
  box-shadow: 0 6px 16px rgba(184, 146, 75, 0.08);
}

.favorite-button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.favorite-icon {
  font-size: 14px;
  line-height: 1;
  transform: translateY(-0.5px);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 10px;
}
.card-user { display: flex; align-items: center; gap: 8px; }
.card-avatar {
  width: 28px;
  height: 28px;
  background: linear-gradient(135deg, var(--accent-purple, #7b2fff), var(--accent-cyan, #00f5d4));
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}
.card-user-info { font-size: 12px; }
.card-user-name { color: var(--text-primary, #e0e6ed); font-weight: 500; }
.card-time { color: var(--text-muted, #6b7280); font-size: 11px; }
.card-actions {
  opacity: 0;
  display: flex;
  gap: 6px;
  transition: opacity 0.2s;
}
.card-action {
  background: none;
  border: none;
  color: var(--accent-cyan, #00f5d4);
  cursor: pointer;
  font-size: 12px;
  padding: 2px 4px;
}
.card-action.danger {
  color: var(--danger-text, #ef4444);
}

.card-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.card-platform {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-muted, #9ca3af);
  background: var(--bg-tertiary, #1f2937);
  padding: 3px 8px;
  border-radius: 4px;
}
.card-clicks {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent-cyan, #00f5d4);
  background: color-mix(in srgb, var(--accent-cyan, #00f5d4) 10%, var(--bg-tertiary, #1f2937));
  border: 1px solid color-mix(in srgb, var(--accent-cyan, #00f5d4) 22%, var(--border-color, #374151));
  border-radius: 4px;
  padding: 3px 8px;
}

.card-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary, #e0e6ed);
  margin-bottom: 8px;
  line-height: 1.4;
}
.card-summary {
  font-size: 13px;
  color: var(--text-muted, #9ca3af);
  line-height: 1.6;
  margin-bottom: 8px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  overflow: hidden;
}
.manual-review-badge {
  display: inline-flex;
  align-items: center;
  margin: 0 0 8px;
  padding: 3px 8px;
  border: 1px solid color-mix(in srgb, #f59e0b 38%, var(--border-color, #374151));
  border-radius: 999px;
  color: #b45309;
  background: color-mix(in srgb, #f59e0b 10%, var(--bg-secondary, #fff));
  font-size: 11px;
  font-weight: 800;
}
.card-note {
  font-size: 12px;
  color: var(--accent-cyan, #00f5d4);
  background: var(--accent-soft, rgba(0, 245, 212, 0.05));
  border-radius: 6px;
  padding: 6px 10px;
  margin-bottom: 8px;
}

.card-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.card-tag {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--bg-tertiary, #1f2937);
  color: var(--accent-cyan, #00f5d4);
}

.card-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--accent-purple, #7b2fff);
  text-decoration: none;
}
.card-link:hover { text-decoration: underline; }

.comment-cloud {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  margin: 13px -4px 0;
  padding: 2px 0;
}

.comment-bubble {
  position: relative;
  max-width: calc(100% - 22px);
  padding: 8px 28px 7px 11px;
  border: 1px solid color-mix(in srgb, var(--accent-cyan, #00f5d4) 38%, var(--border-color, #374151));
  border-radius: 16px 16px 16px 5px;
  color: var(--text-primary, #e0e6ed);
  background:
    radial-gradient(circle at 12% 8%, rgba(255,255,255,0.16), transparent 34%),
    linear-gradient(135deg, rgba(0,245,212,0.16), rgba(123,47,255,0.12));
  box-shadow: 0 10px 28px rgba(0,0,0,0.16);
}

.comment-bubble::before {
  content: '';
  position: absolute;
  left: 12px;
  bottom: -6px;
  width: 11px;
  height: 11px;
  border-left: 1px solid color-mix(in srgb, var(--accent-cyan, #00f5d4) 38%, var(--border-color, #374151));
  border-bottom: 1px solid color-mix(in srgb, var(--accent-cyan, #00f5d4) 38%, var(--border-color, #374151));
  background: color-mix(in srgb, var(--bg-secondary, #111827) 70%, var(--accent-cyan, #00f5d4) 18%);
  transform: rotate(-42deg);
}

.comment-text {
  display: block;
  font-size: 12px;
  line-height: 1.45;
}

.comment-meta {
  display: block;
  margin-top: 3px;
  font-size: 10px;
  color: var(--text-muted, #9ca3af);
}

.comment-delete {
  position: absolute;
  top: 5px;
  right: 7px;
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 50%;
  color: var(--text-muted, #9ca3af);
  background: rgba(255,255,255,0.08);
  cursor: pointer;
  line-height: 16px;
  padding: 0;
}

.comment-delete:hover {
  color: var(--danger-text, #ef4444);
  background: rgba(239,68,68,0.14);
}

.comment-composer {
  display: none;
}

.comment-menu-mask {
  position: fixed;
  inset: 0;
  z-index: 260;
  background: transparent;
}

.comment-menu {
  position: fixed;
  width: min(320px, calc(100vw - 24px));
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--accent-cyan, #00f5d4) 34%, var(--border-color, #374151));
  border-radius: 16px;
  background:
    radial-gradient(circle at 8% 0%, rgba(0,245,212,0.14), transparent 38%),
    var(--bg-secondary, #111827);
  box-shadow: 0 18px 50px rgba(0,0,0,0.28);
}

.comment-menu-title {
  color: var(--text-primary, #e0e6ed);
  font-size: 13px;
  font-weight: 700;
}

.comment-menu-subtitle {
  overflow: hidden;
  margin: 4px 0 10px;
  color: var(--text-muted, #9ca3af);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-input {
  width: 100%;
  border: 1px solid var(--border-color, #374151);
  border-radius: 999px;
  padding: 9px 12px;
  color: var(--text-primary, #e0e6ed);
  background: color-mix(in srgb, var(--bg-tertiary, #1f2937) 82%, transparent);
  font-size: 12px;
}

.comment-input:focus {
  outline: none;
  border-color: var(--accent-cyan, #00f5d4);
  box-shadow: 0 0 0 3px rgba(0,245,212,0.08);
}

.comment-menu-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

.comment-menu-cancel,
.comment-submit {
  border: 0;
  border-radius: 999px;
  padding: 7px 12px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.comment-menu-cancel {
  color: var(--text-muted, #9ca3af);
  background: var(--bg-tertiary, #1f2937);
}

.comment-submit {
  color: #061014;
  background: linear-gradient(135deg, var(--accent-cyan, #00f5d4), #a7f3d0);
}

.comment-submit:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ── 空状态 ── */
.empty-state {
  text-align: center;
  padding: 80px 20px;
  color: var(--text-muted, #6b7280);
}
.empty-icon { font-size: 48px; margin-bottom: 16px; }
.empty-state h3 { color: var(--text-secondary, #9ca3af); margin-bottom: 8px; }
.empty-state p { font-size: 14px; }

/* ── 按钮 & 输入框（复用全局样式） ── */
.btn { width: 100%; padding: 12px; border: none; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; transition: all 0.2s; }
.btn-primary { background: linear-gradient(135deg, var(--accent-purple, #7b2fff), var(--accent-cyan, #00f5d4)); color: #fff; }
.btn-primary:hover { opacity: 0.9; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

.inp {
  width: 100%;
  background: var(--bg-tertiary, #1f2937);
  border: 1px solid var(--border-color, #374151);
  border-radius: 8px;
  padding: 10px 12px;
  color: var(--text-primary, #e0e6ed);
  font-size: 14px;
  font-family: inherit;
}
.inp:focus { outline: none; border-color: var(--accent-purple, #7b2fff); }

.spinner-sm {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid var(--chip-border, rgba(255,255,255,0.3));
  border-top-color: var(--accent-purple, #fff);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  vertical-align: middle;
}
@keyframes spin { to { transform: rotate(360deg); } }

.edit-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.56);
}
.edit-dialog {
  width: min(720px, 100%);
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  background: var(--bg-secondary, #111827);
  border: 1px solid var(--border-color, #374151);
  border-radius: 12px;
  padding: 18px;
  box-shadow: var(--shadow-lg);
}
.edit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  color: var(--text-primary, #e0e6ed);
}
.edit-close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: var(--bg-tertiary, #1f2937);
  color: var(--text-muted, #9ca3af);
  cursor: pointer;
  font-size: 18px;
}
.edit-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.edit-grid label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--text-muted, #9ca3af);
  font-size: 12px;
}
.edit-grid .wide {
  grid-column: 1 / -1;
}
.edit-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}
.edit-footer .btn {
  width: auto;
  min-width: 92px;
}
.btn-secondary {
  background: var(--bg-tertiary, #1f2937);
  color: var(--text-primary, #e0e6ed);
  border: 1px solid var(--border-color, #374151);
}

.mine-mark,
.excellent {
  display: inline-flex;
  margin-left: 6px;
  padding: 2px 6px;
  border-radius: 999px;
  color: #fff;
  background: var(--accent-purple, #7b2fff);
  font-size: 10px;
  vertical-align: middle;
}
.tier-badge,
.target-account {
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
}
.tier-夯 { color: #7c2d12; background: #fed7aa; }
.tier-顶级 { color: #713f12; background: #fef08a; }
.tier-人上人 { color: #075985; background: #bae6fd; }
.tier-NPC { color: var(--text-muted, #667085); background: var(--bg-tertiary, #eef2f6); }
.target-account { color: var(--accent-purple, #7b2fff); border: 1px solid color-mix(in srgb, var(--accent-purple, #7b2fff) 30%, transparent); }
.locked-likes {
  margin: 0 0 9px;
  color: var(--text-muted, #667085);
  font-size: 11px;
}

.weekly-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px;
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 16px;
  color: var(--text-primary, #1f2937);
  background: var(--bg-secondary, #fff);
  box-shadow: var(--shadow);
}
.weekly-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 18px;
}
.weekly-toolbar h3 { margin: 0 0 5px; font-size: 20px; }
.weekly-toolbar p { margin: 0; color: var(--text-muted, #667085); font-size: 13px; }
.roster-state { display: flex; align-items: center; gap: 10px; color: var(--text-muted, #667085); font-size: 12px; }
.roster-state button,
.week-select {
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 9px;
  padding: 8px 11px;
  color: var(--text-primary, #1f2937);
  background: var(--bg-tertiary, #f4f6f8);
  cursor: pointer;
}
.state-synced span { color: #059669; }
.binding-alert {
  margin-bottom: 14px;
  padding: 11px 13px;
  border: 1px solid rgba(245,158,11,.35);
  border-radius: 10px;
  color: #b45309;
  background: rgba(245,158,11,.1);
  font-size: 13px;
}
.progress-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 13px;
}
.progress-card {
  padding: 15px;
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 13px;
  background: color-mix(in srgb, var(--bg-tertiary, #f4f6f8) 72%, transparent);
}
.progress-card.done { border-color: rgba(16,185,129,.4); background: rgba(16,185,129,.07); }
.progress-card-head span { color: var(--accent-purple, #7b2fff); font-size: 18px; font-weight: 800; }
.progress-card-foot { color: var(--text-muted, #667085); font-size: 11px; }

.podium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: 12px;
  max-width: 760px;
  margin: 28px auto 24px;
}
.podium-card {
  min-height: 125px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border: 1px solid var(--border-color, #dce3eb);
  border-radius: 15px 15px 7px 7px;
  background: linear-gradient(160deg, color-mix(in srgb, var(--accent-purple, #7b2fff) 9%, var(--bg-secondary, #fff)), var(--bg-secondary, #fff));
}
.podium-card.place-1 { min-height: 165px; border-color: rgba(245,158,11,.45); }
.podium-card.place-3 { min-height: 105px; }
.podium-medal { font-size: 27px; }
.podium-card b { color: var(--accent-purple, #7b2fff); }
.podium-card small { color: var(--text-muted, #667085); }
.ranking-table-wrap { overflow-x: auto; }
.ranking-table { width: 100%; border-collapse: collapse; min-width: 760px; font-size: 13px; }
.ranking-table th,
.ranking-table td { padding: 11px 10px; border-bottom: 1px solid var(--border-color, #dce3eb); text-align: left; }
.ranking-table th { color: var(--text-muted, #667085); font-size: 11px; }

@media (max-width: 1180px) {
  .idea-board-toolbar {
    grid-template-columns: minmax(320px, 1fr) auto;
  }
  .view-switcher { grid-column: 2; }
  .board-tools {
    grid-column: 1 / -1;
    justify-self: end;
  }
}

@media (max-width: 760px) {
  .idea-board { overflow-y: auto; }
  .idea-board-toolbar {
    grid-template-columns: 1fr;
    margin-top: 0;
  }
  .view-switcher {
    grid-column: 1;
    grid-row: 1;
    justify-self: center;
    transform: none;
  }
  .my-weekly-reminder {
    grid-column: 1;
    grid-row: 2;
    justify-self: stretch;
    width: 100%;
  }
  .board-tools {
    grid-column: 1;
    grid-row: 3;
    width: 100%;
    justify-content: space-between;
    overflow-x: auto;
  }
  .board-layout { flex-direction: column; overflow: visible; }
  .upload-panel { width: auto; }
  .weekly-toolbar { flex-direction: column; }
  .podium { gap: 6px; }
  .podium-card { min-height: 105px; }
  .podium-card.place-1 { min-height: 135px; }
}
</style>

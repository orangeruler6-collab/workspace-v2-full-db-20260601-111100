<template>
  <div class="ops-module">
    <div class="module-page-header">
      <div class="module-page-title">
        <span class="module-page-icon">📊</span>
        <div class="module-page-copy">
          <div class="module-page-kicker">PROFIT BOARD</div>
          <h2>流水看板</h2>
        </div>
      </div>
      <button class="ai-chat-btn" @click="openAiChat" title="AI分析">🤖 AI分析</button>
    </div>

    <div class="group-tabs">
      <button class="group-tab department-tab" :class="{ active: isDepartmentView }" @click="switchDepartment">部门总览</button>
      <button v-for="g in GROUPS" :key="g.id" class="group-tab" :class="{ active: !isDepartmentView && !isDataManageView && activeGroup === g.id }" @click="switchGroup(g.id)">{{ g.label }}</button>
      <button class="group-tab manage-tab" :class="{ active: isDataManageView }" @click="switchDataManage">管理数据</button>
    </div>

    <div class="year-month-bar">
      <select class="inp ym-select" v-model="selectedYear" @change="onFilterChange">
        <option v-for="y in availableYears" :key="y" :value="y">{{ y }}年</option>
      </select>
      <select class="inp ym-select" v-model="selectedMonth" @change="onFilterChange">
        <option value="">全部月份</option>
        <option v-for="m in 12" :key="m" :value="m">{{ m }}月</option>
      </select>
      <label v-if="!isDepartmentView" class="target-editor">
        <span>毛利目标</span>
        <input
          class="inp target-input"
          type="number"
          min="0"
          step="1000"
          v-model.number="targetDraft"
          @change="saveProfitTarget"
          @keyup.enter="saveProfitTarget"
        />
      </label>
      <span class="ym-info" v-if="prevMonthData">
        上月对比: <span :class="prevMonthDiff >= 0 ? 'diff-up' : 'diff-down'">{{ prevMonthDiff >= 0 ? '+' : '' }}{{ prevMonthDiff }}%</span>
      </span>
    </div>

    <section v-if="!isDepartmentView && !isDataManageView" class="strategy-board" :class="{ collapsed: !strategyExpanded }">
      <div class="strategy-heading">
        <div>
          <span class="strategy-kicker">WEEKLY STRATEGY</span>
          <strong>战略落地事项</strong>
          <small>建议维护 2–3 项，勾选结果将同步到项目助手周报</small>
        </div>
        <button class="strategy-toggle" type="button" :aria-expanded="strategyExpanded" @click="strategyExpanded = !strategyExpanded">
          <span class="strategy-progress" :class="{ done: strategyItems.length && strategyCompletedCount === strategyItems.length }">
            {{ strategyCompletedCount }}/{{ strategyItems.length }} 已完成
          </span>
          <span class="strategy-toggle-icon">{{ strategyExpanded ? '收起' : '展开' }} {{ strategyExpanded ? '⌃' : '⌄' }}</span>
        </button>
      </div>
      <template v-if="strategyExpanded">
        <div v-if="!selectedMonth" class="strategy-empty">请选择具体月份后维护战略事项</div>
        <div v-else-if="strategyLoading" class="strategy-empty">正在读取战略事项…</div>
        <template v-else>
        <div v-for="item in strategyItems" :key="item.id" class="strategy-item" :class="{ completed: item.completed }">
          <label class="strategy-check" title="由负责人确认是否完成">
            <input type="checkbox" v-model="item.completed" @change="saveStrategyItem(item)" />
            <span></span>
          </label>
          <input
            class="strategy-content"
            v-model="item.content"
            maxlength="300"
            aria-label="战略事项"
            @change="saveStrategyItem(item)"
            @keyup.enter="$event.target.blur()"
          />
          <button class="strategy-delete" type="button" title="删除事项" @click="removeStrategyItem(item)">删除</button>
        </div>
        <div class="strategy-add">
          <input
            class="inp"
            v-model.trim="newStrategyText"
            maxlength="300"
            placeholder="填写本月需要在周报跟进的战略事项"
            @keyup.enter="addStrategyItem"
          />
          <button class="btn btn-primary btn-sm" type="button" :disabled="strategySaving || !newStrategyText" @click="addStrategyItem">添加事项</button>
        </div>
        </template>
      </template>
    </section>

    <section v-if="isDataManageView" class="data-manage-board">
      <div class="data-manage-toolbar">
        <div class="data-manage-title">
          <span>DATA MANAGE</span>
          <strong>流水数据管理</strong>
          <em>{{ selectedYear }}年{{ selectedMonth ? selectedMonth + '月' : '全部月份' }} · {{ dataManageFilteredItems.length }} 条</em>
        </div>
        <div class="data-manage-kpis">
          <article class="primary">
            <span>筛选流水</span>
            <strong>￥{{ dataManageSummary.revenue.toLocaleString() }}</strong>
            <em>{{ dataManageSummary.count }} 条 · 均单 ￥{{ dataManageSummary.avgRevenue.toLocaleString() }}</em>
          </article>
          <article>
            <span>预估毛利</span>
            <strong>￥{{ dataManageSummary.margin.toLocaleString() }}</strong>
            <em>毛利率 {{ dataManageSummary.marginRate }}%</em>
          </article>
          <article>
            <span>一口价 / 非一口价</span>
            <strong>{{ dataManageSummary.onePrice }} / {{ dataManageSummary.nonOnePrice }}</strong>
            <em>非一口价 ￥{{ dataManageSummary.nonOnePriceRevenue.toLocaleString() }}</em>
          </article>
          <article>
            <span>游戏 / 非游</span>
            <strong>{{ dataManageSummary.game }} / {{ dataManageSummary.nonGame }}</strong>
            <em>未标 {{ dataManageSummary.unknownProductLine }} 条</em>
          </article>
          <article>
            <span>执行状态</span>
            <strong>{{ dataManageSummary.published }} / {{ dataManageSummary.unpublished }} / {{ dataManageSummary.cancelled }}</strong>
            <em>已发布 / 未发布 / 撤单</em>
          </article>
        </div>
        <div class="data-manage-actions">
          <button class="btn btn-primary btn-sm" @click="openCreateModal">手动新增</button>
          <button class="btn btn-ghost btn-sm" :class="{ active: dataManagePanel === 'import' }" @click="toggleDataManagePanel('import')">规则导入</button>
          <button class="btn btn-ghost btn-sm" :class="{ active: dataManagePanel === 'filters' }" @click="toggleDataManagePanel('filters')">高级筛选</button>
          <button class="btn btn-ghost btn-sm" :class="{ active: dataManagePanel === 'tools' || dataManagePanel === 'export' }" @click="toggleDataManagePanel('tools')">更多操作</button>
        </div>
      </div>

      <div class="data-manage-quickbar">
        <label>
          <span>组别</span>
          <select class="inp" v-model="dataManageFilters.group">
            <option value="">全部组别</option>
            <option v-for="group in GROUPS" :key="'manage-group-' + group.id" :value="group.label">{{ group.label }}</option>
          </select>
        </label>
        <label>
          <span>项目关键词</span>
          <input class="inp" v-model.trim="dataManageFilters.keyword" placeholder="项目、备注、单号、链接" />
        </label>
        <label>
          <span>平台</span>
          <select class="inp" v-model="dataManageFilters.platform">
            <option value="">全部平台</option>
            <option v-for="platform in dataManagePlatformOptions" :key="'manage-platform-' + platform" :value="platform">{{ platform }}</option>
          </select>
        </label>
        <label>
          <span>业务口径</span>
          <div class="filter-segments">
            <button type="button" :class="{ active: dataManageFilters.priceMode === '' }" @click="dataManageFilters.priceMode = ''">全部</button>
            <button type="button" :class="{ active: dataManageFilters.priceMode === 'onePrice' }" @click="dataManageFilters.priceMode = 'onePrice'">一口价</button>
            <button type="button" :class="{ active: dataManageFilters.priceMode === 'nonOnePrice' }" @click="dataManageFilters.priceMode = 'nonOnePrice'">非一口价</button>
          </div>
        </label>
        <label>
          <span>游戏/非游</span>
          <div class="filter-segments">
            <button type="button" :class="{ active: dataManageFilters.productLine === '' }" @click="dataManageFilters.productLine = ''">全部</button>
            <button type="button" :class="{ active: dataManageFilters.productLine === 'game' }" @click="dataManageFilters.productLine = 'game'">游戏</button>
            <button type="button" :class="{ active: dataManageFilters.productLine === 'nonGame' }" @click="dataManageFilters.productLine = 'nonGame'">非游</button>
            <button type="button" :class="{ active: dataManageFilters.productLine === 'unknown' }" @click="dataManageFilters.productLine = 'unknown'">未标</button>
          </div>
        </label>
        <label>
          <span>执行状态</span>
          <select class="inp" v-model="dataManageFilters.publishStatus">
            <option value="">全部状态</option>
            <option value="published">已发布</option>
            <option value="unpublished">未发布</option>
            <option value="cancelled">撤单</option>
          </select>
        </label>
        <label>
          <span>排序</span>
          <select class="inp" v-model="dataManageFilters.sortBy">
            <option value="created_desc">最新录入</option>
            <option value="revenue_desc">流水从高到低</option>
            <option value="margin_desc">毛利从高到低</option>
            <option value="project_asc">项目 A-Z</option>
            <option value="group_asc">组别 A-Z</option>
          </select>
        </label>
        <button class="btn btn-ghost btn-sm" @click="clearDataManageFilters">清空</button>
      </div>

      <div v-if="editModal.show" class="data-manage-editor data-manage-panel">
        <div class="data-manage-editor-head">
          <div>
            <span>{{ editModal.mode === 'create' ? 'NEW RECORD' : 'EDIT RECORD' }}</span>
            <strong>{{ editModal.mode === 'create' ? '新增流水记录' : '修改流水记录' }}</strong>
          </div>
          <button class="btn btn-ghost btn-sm" @click="closeEditModal">收起</button>
        </div>
        <div class="modal-form inline-profit-form">
          <div class="mf-row"><label>归属组</label>
            <select class="inp" v-model="editModal.data.组别">
              <option v-for="group in GROUPS" :key="'inline-group-' + group.id" :value="group.label">{{ group.label }}</option>
            </select>
          </div>
          <div class="mf-row"><label>账号</label><input class="inp" v-model="editModal.data.账号" placeholder="账号 / 素材 / 平台收益"></div>
          <div class="mf-row mf-wide"><label>产品/项目</label><input class="inp" v-model="editModal.data.项目" placeholder="产品或项目名"></div>
          <div class="mf-row"><label>业务口径</label>
            <select class="inp" v-model="editModal.data.类型">
              <option v-for="type in PROFIT_BUSINESS_TYPES" :key="'inline-type-' + type" :value="type">{{ type }}</option>
            </select>
          </div>
          <div class="mf-row"><label>游戏/非游</label>
            <select class="inp" v-model="editModal.data.产品线">
              <option value="">未填写</option>
              <option value="游戏">游戏</option>
              <option value="非游">非游</option>
            </select>
          </div>
          <div class="mf-row"><label>平台</label>
            <select class="inp" v-model="editModal.data.平台">
              <option v-for="platform in PROFIT_PLATFORM_OPTIONS" :key="'inline-platform-' + platform" :value="platform">{{ platform }}</option>
            </select>
          </div>
          <div class="mf-row"><label>档期</label><input class="inp" v-model="editModal.data.档期"></div>
          <div class="mf-row"><label>下单金额（元）</label><input class="inp" type="number" v-model.number="editModal.data.下单金额"></div>
          <div class="mf-row"><label>返点金额（元）</label><input class="inp" type="number" v-model.number="editModal.data.返点金额"></div>
          <div class="mf-row"><label>最终合作价/流水（元）</label><input class="inp" type="number" v-model.number="editModal.data.费用" @input="syncManualFinancials"></div>
          <div class="mf-row"><label>预估毛利（元）</label><input class="inp" type="number" v-model.number="editModal.data.毛利" @input="syncManualFinancials"></div>
          <div class="mf-row"><label>来源</label>
            <select class="inp" v-model="editModal.data.来源">
              <option value="manual">手动录入</option>
              <option value="ai">AI解析</option>
              <option value="excel">Excel导入</option>
            </select>
          </div>
          <label class="mf-check inline-check">
            <input type="checkbox" v-model="editModal.data.内部分成" @change="syncInternalSplitDefaults">
            <span>内部代做分成</span>
          </label>
          <div class="mf-row"><label>执行状态</label>
            <select class="inp" v-model="editModal.data.执行状态" @change="syncPublishStatusFromExecution(editModal.data)">
              <option v-for="status in PROFIT_STATUS_OPTIONS" :key="'inline-status-' + status" :value="status">{{ status }}</option>
            </select>
          </div>
          <div class="mf-split-grid mf-wide">
            <label><span>发布日期</span><input class="inp" v-model="editModal.data.发布日期" placeholder="例如 2026-06-10"></label>
            <label><span>发布链接</span><input class="inp" v-model="editModal.data.链接" placeholder="粘贴链接，表格只显示打开按钮"></label>
          </div>
          <div class="mf-split-grid mf-wide">
            <label><span>锁档日期</span><input class="inp" v-model="editModal.data.锁档日期" placeholder="例如 2026-06-10"></label>
            <label><span>原ID</span><input class="inp" v-model="editModal.data.原ID" placeholder="源表原ID"></label>
            <label><span>单号</span><input class="inp" v-model="editModal.data.单号" placeholder="单号"></label>
            <label><span>CRM单号</span><input class="inp" v-model="editModal.data.CRM单号" placeholder="CRM单号"></label>
          </div>
          <div v-if="editModal.data.内部分成" class="mf-split-grid mf-wide">
            <label><span>原组</span>
              <select class="inp" v-model="editModal.data.原组">
                <option v-for="group in GROUPS" :key="'inline-origin-' + group.id" :value="group.label">{{ group.label }}</option>
              </select>
            </label>
            <label><span>代做组</span>
              <select class="inp" v-model="editModal.data.代做组">
                <option value="">请选择代做组</option>
                <option v-for="group in GROUPS" :key="'inline-producer-' + group.id" :value="group.label">{{ group.label }}</option>
              </select>
            </label>
            <label><span>原组比例 %</span><input class="inp" type="number" min="0" max="100" v-model.number="editModal.data.原组比例"></label>
            <label><span>代做比例 %</span><input class="inp" type="number" min="0" max="100" v-model.number="editModal.data.代做比例"></label>
          </div>
          <div class="mf-row mf-wide"><label>备注</label><input class="inp" v-model="editModal.data.备注"></div>
        </div>
        <div class="modal-actions inline-actions">
          <button class="btn btn-primary" @click="doEditRecord">{{ editModal.mode === 'create' ? '新增' : '保存' }}</button>
          <button class="btn btn-ghost btn-sm" @click="closeEditModal">取消</button>
        </div>
      </div>

      <div v-if="dataManagePanel === 'filters'" class="data-manage-filters data-manage-panel">
        <label>
          <span>账号</span>
          <input class="inp" v-model.trim="dataManageFilters.account" placeholder="账号 / 平台收益 / 素材" />
        </label>
        <label>
          <span>业务口径</span>
          <select class="inp" v-model="dataManageFilters.type">
            <option value="">全部类型</option>
            <option v-for="type in dataManageTypeOptions" :key="'manage-type-' + type" :value="type">{{ type }}</option>
          </select>
        </label>
        <label>
          <span>来源</span>
          <select class="inp" v-model="dataManageFilters.source">
            <option value="">全部来源</option>
            <option value="manual">手动录入</option>
            <option value="ai">AI解析</option>
            <option value="excel">Excel导入</option>
          </select>
        </label>
        <label>
          <span>流水区间</span>
          <div class="range-inputs">
            <input class="inp" type="number" min="0" v-model.number="dataManageFilters.revenueMin" placeholder="最小" />
            <input class="inp" type="number" min="0" v-model.number="dataManageFilters.revenueMax" placeholder="最大" />
          </div>
        </label>
        <label>
          <span>毛利区间</span>
          <div class="range-inputs">
            <input class="inp" type="number" v-model.number="dataManageFilters.marginMin" placeholder="最小" />
            <input class="inp" type="number" v-model.number="dataManageFilters.marginMax" placeholder="最大" />
          </div>
        </label>
        <div class="data-manage-filter-summary">
          <span>发布 {{ dataManageSummary.published }} / 未发 {{ dataManageSummary.unpublished }} / 撤单 {{ dataManageSummary.cancelled }}</span>
          <span>流水 ￥{{ dataManageSummary.revenue.toLocaleString() }}</span>
          <span>毛利 ￥{{ dataManageSummary.margin.toLocaleString() }}</span>
        </div>
      </div>

      <div v-if="dataManagePanel === 'tools'" class="data-manage-tools data-manage-panel">
        <div>
          <strong>常用操作</strong>
          <span>导出 / 刷新</span>
        </div>
        <div class="data-manage-tool-grid">
          <button class="btn btn-ghost btn-sm" @click="openCreateNonOnePriceModal">新增非一口价</button>
          <button class="btn btn-ghost btn-sm" :disabled="feishuPulling" @click="pullCurrentProfitsFromWecom">{{ feishuPulling ? '拉取中...' : '拉取企微表' }}</button>
          <button class="btn btn-ghost btn-sm" :disabled="loadingDepartment" @click="loadDepartmentData">刷新数据</button>
          <button class="btn btn-ghost btn-sm" :disabled="!dataManageFilteredItems.length" @click="exportManagedData">导出筛选结果</button>
          <button class="btn btn-ghost btn-sm" :class="{ active: dataManagePanel === 'export' }" @click="toggleDataManagePanel('export')">导出字段配置</button>
        </div>
      </div>

      <div v-if="dataManagePanel === 'import'" class="data-manage-import data-manage-panel">
        <div class="data-manage-import-head">
          <div>
            <strong>规则拆解导入</strong>
            <span>粘贴商务确认/锁档信息，会按达人、金额、返点和档期拆成多条流水。</span>
          </div>
          <div class="data-manage-actions">
            <button class="btn btn-primary btn-sm" :disabled="profitParsing" @click="parseProfitTextRule">{{ profitParsing && profitParseMode === 'rule' ? '解析中...' : '规则拆解' }}</button>
          </div>
        </div>
        <textarea
          v-model="profitText"
          class="inp data-manage-textarea"
          rows="7"
          placeholder="粘贴商务确认信息，例如：商务、标的、达人、平台、发布时间、费用明细。系统会优先取“实际合作金额”，自动拆成达人流水。"
        ></textarea>
        <div v-if="parsedRecords.length" class="parsed-preview manage-preview">
          <div class="pp-head">
            <span>组别</span><span>账号</span><span>项目</span><span>平台</span><span>流水</span><span>毛利</span><span>档期</span><span>备注</span>
          </div>
          <div v-for="(r,i) in parsedRecords" :key="'manage-preview-' + i" class="pp-row">
            <span>{{ r.grp || inferGroupFromAccount(r.account) || currentGroupLabel }}</span>
            <span>{{ r.account }}</span>
            <span>{{ r.project }}</span>
            <span>{{ r.platform }}</span>
            <span class="fee">￥{{ Number(r.fee || 0).toLocaleString() }}</span>
            <span class="fee accent">￥{{ Number(r.margin || 0).toLocaleString() }}</span>
            <span>{{ r.schedule }}</span>
            <span>{{ r.note }}</span>
          </div>
          <div class="pp-actions">
            <button class="btn btn-primary" :disabled="profitWriting" @click="writeParsedRecords">{{ profitWriting ? '写入中...' : '增量写入数据库（' + parsedRecords.length + '条）' }}</button>
            <button class="btn btn-ghost btn-sm" @click="parsedRecords=[]">取消</button>
          </div>
        </div>
        <div v-if="parsedError" class="parsed-error">{{ parsedError }}</div>
      </div>

      <div v-if="dataManagePanel === 'export'" class="data-manage-export data-manage-panel">
        <div>
          <strong>导出字段</strong>
          <span>已选 {{ selectedExportFieldCount }} / {{ DATA_MANAGE_EXPORT_FIELDS.length }} 个表头</span>
        </div>
        <div class="export-field-grid">
          <label v-for="field in DATA_MANAGE_EXPORT_FIELDS" :key="field.key">
            <input type="checkbox" v-model="exportFieldSelection[field.key]" />
            <span>{{ field.label }}</span>
          </label>
        </div>
        <div class="export-field-actions">
          <button class="btn btn-ghost btn-sm" @click="selectAllExportFields">全选字段</button>
          <button class="btn btn-ghost btn-sm" @click="resetExportFields">恢复常用字段</button>
          <button class="btn btn-ghost btn-sm" @click="clearDataManageFilters">清空筛选</button>
        </div>
      </div>

      <div class="data-manage-table">
        <div class="data-manage-head">
          <label class="table-filter-cell"><span>组别</span><select v-model="dataManageFilters.group"><option value="">全部</option><option v-for="group in GROUPS" :key="'head-group-' + group.id" :value="group.label">{{ group.label }}</option></select></label>
          <label class="table-filter-cell"><span>档期</span><input v-model.trim="dataManageFilters.schedule" placeholder="筛档期" /></label>
          <label class="table-filter-cell"><span>发布日期</span><input v-model.trim="dataManageFilters.releaseDate" placeholder="筛日期" /></label>
          <label class="table-filter-cell"><span>项目</span><input v-model.trim="dataManageFilters.keyword" placeholder="筛项目" /></label>
          <label class="table-filter-cell"><span>账号</span><input v-model.trim="dataManageFilters.account" placeholder="筛账号" /></label>
          <label class="table-filter-cell"><span>类型</span><select v-model="dataManageFilters.priceMode"><option value="">全部</option><option value="onePrice">一口价</option><option value="nonOnePrice">非一口价</option></select></label>
          <label class="table-filter-cell"><span>平台</span><select v-model="dataManageFilters.platform"><option value="">全部</option><option v-for="platform in dataManagePlatformOptions" :key="'head-platform-' + platform" :value="platform">{{ platform }}</option></select></label>
          <label class="table-filter-cell"><span>流水</span><input v-model.trim="dataManageFilters.revenueMin" placeholder="最低" inputmode="numeric" /></label>
          <label class="table-filter-cell"><span>毛利</span><input v-model.trim="dataManageFilters.marginMin" placeholder="最低" inputmode="numeric" /></label>
          <label class="table-filter-cell"><span>状态</span><select v-model="dataManageFilters.publishStatus"><option value="">全部</option><option value="published">已发布</option><option value="unpublished">未发布</option><option value="cancelled">撤单</option></select></label>
          <label class="table-filter-cell"><span>链接</span><select v-model="dataManageFilters.linkState"><option value="">全部</option><option value="has">有链接</option><option value="empty">无链接</option></select></label>
          <span class="table-filter-actions"><button class="btn-op btn-edit" type="button" @click="clearDataManageFilters">清空</button></span>
        </div>
        <div v-if="loadingDepartment && !departmentLoaded" class="loading-text">加载数据中...</div>
        <template v-else-if="dataManageFilteredItems.length">
          <div
            v-for="item in dataManageFilteredItems"
            :key="'manage-' + item.id"
            class="data-manage-row editable-row"
            :class="{ saving: quickSavingIds.has(item.id) }">
            <span>
              <select class="grid-edit" v-model="item.组别" @change="saveQuickEdit(item)">
                <option v-for="group in GROUPS" :key="'row-group-' + group.id" :value="group.label">{{ group.label }}</option>
              </select>
            </span>
            <span><input class="grid-edit" v-model="item.档期" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span><input class="grid-edit" v-model="item.发布日期" placeholder="待发布" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span class="proj-name" :title="item.项目"><input class="grid-edit" v-model="item.项目" placeholder="未命名项目" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span><input class="grid-edit" v-model="item.账号" placeholder="账号" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span>
              <select class="grid-edit" v-model="item.类型" @change="saveQuickEdit(item)">
                <option v-for="type in PROFIT_BUSINESS_TYPES" :key="'row-type-' + type" :value="type">{{ type }}</option>
              </select>
            </span>
            <span>
              <select class="grid-edit" v-model="item.平台" @change="saveQuickEdit(item)">
                <option v-for="platform in PROFIT_PLATFORM_OPTIONS" :key="'row-platform-' + platform" :value="platform">{{ platform }}</option>
              </select>
            </span>
            <span><input class="grid-edit amount-input" type="number" v-model.number="item.费用" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span><input class="grid-edit amount-input accent" type="number" v-model.number="item.毛利" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span>
              <select class="grid-edit status-edit" v-model="item.执行状态" @change="saveQuickEdit(item)">
                <option v-for="status in PROFIT_STATUS_OPTIONS" :key="'row-status-' + status" :value="status">{{ status }}</option>
              </select>
            </span>
            <span><input class="grid-edit link-edit" v-model="item.链接" placeholder="发布链接" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
            <span class="pt-actions">
              <button v-if="item.链接" class="btn-op btn-link" @click="openProfitLink(item.链接)">打开</button>
              <button class="btn-op btn-edit" @click="openEditModal(item)">详情</button>
              <button class="btn-op btn-del" @click="deleteItem(item.id)">删除</button>
            </span>
          </div>
        </template>
        <div v-else class="loading-text">当前筛选下暂无数据。</div>
      </div>
    </section>

    <div v-else-if="isDepartmentView" class="department-board">
      <div class="department-hero">
        <div class="department-hero-main">
          <span class="dept-eyebrow">部门流水总览</span>
          <strong>￥{{ departmentSummary.total.toLocaleString() }}</strong>
          <em>{{ selectedYear }}年{{ selectedMonth ? selectedMonth + '月' : '全部月份' }}流水，覆盖 {{ departmentSummary.groupCount }} 个组 / {{ departmentSummary.accountCount }} 个账号</em>
        </div>
        <div class="department-hero-stats">
          <div><span>部门毛利</span><strong>￥{{ departmentSummary.margin.toLocaleString() }}</strong></div>
          <div><span>毛利率</span><strong>{{ departmentSummary.marginRate }}%</strong></div>
          <div><span>一口价项目数</span><strong>{{ departmentSummary.projectCount }}</strong></div>
          <div><span>商单数</span><strong>{{ departmentSummary.commercialOrderCount }}</strong></div>
        </div>
      </div>
      <div class="department-target-grid">
        <article class="department-target-card">
          <div class="target-card-head">
            <span>毛利目标</span>
            <strong>{{ departmentTargetSummary.marginRate }}%</strong>
          </div>
          <div class="target-card-main">
            <em>已完成 ￥{{ departmentSummary.margin.toLocaleString() }}</em>
            <label>
              <span>月目标</span>
              <input class="inp target-input" type="number" min="0" step="1000" v-model.number="departmentTargetDraft.margin" @change="saveDepartmentTargets" @keyup.enter="$event.target.blur()" />
            </label>
          </div>
          <div class="target-progress accent"><i :style="{ width: Math.min(departmentTargetSummary.marginRate, 100) + '%' }"></i></div>
          <small>还差 ￥{{ departmentTargetSummary.marginGap.toLocaleString() }}</small>
        </article>
      </div>
      <div class="history-compare-strip">
        <article v-for="card in historyComparison.cards" :key="'dept-' + card.key">
          <span>{{ card.label }}</span>
          <strong>{{ card.value }}</strong>
          <em>{{ card.note }}</em>
        </article>
      </div>
      <div class="history-compare-note">环比/同比按当前账号集合对齐历史数据；账号跨组时跟账号走。</div>

      <div class="dept-import-card">
        <div class="dept-import-copy">
          <strong>全部门增量导入</strong>
          <span>导入 Excel 里新增的数据；库里已有但 Excel 没出现的手工补录、平台收益、素材代做都会保留。</span>
          <em v-if="deptImport.fileName">已选择：{{ deptImport.fileName }}</em>
        </div>
        <label class="dept-import-drop" :class="{ busy: deptImport.parsing || profitWriting }">
          <input type="file" accept=".xlsx,.xls" :disabled="deptImport.parsing || profitWriting" @change="onDepartmentImportFileChange" />
          <span>{{ deptImport.parsing ? '解析中...' : '选择 Excel 增量导入' }}</span>
        </label>
      </div>

      <div v-if="loadingDepartment" class="loading-text">加载部门数据中...</div>
      <template v-else>
        <div class="dept-panel wide matrix-panel">
          <div class="dept-panel-title">业务模块</div>
          <div class="matrix-summary">
            <span>模块覆盖 ￥{{ platformVerticalCoverage.matchedRevenue.toLocaleString() }} / {{ platformVerticalCoverage.matchedCount }}条</span>
            <span>未纳入 ￥{{ platformVerticalCoverage.unmatchedRevenue.toLocaleString() }} / {{ platformVerticalCoverage.unmatchedCount }}条</span>
          </div>
          <div class="platform-matrix">
            <div v-for="item in platformVerticalBoard" :key="item.name" class="matrix-tile">
              <div class="matrix-head">
                <strong>{{ item.name }}</strong>
                <span>{{ item.count }}条</span>
              </div>
              <div class="matrix-money">￥{{ item.revenue.toLocaleString() }}</div>
              <div class="matrix-meta">毛利率 {{ item.marginRate }}% · 占比 {{ item.share }}%</div>
              <div class="matrix-bar"><i :style="{ width: item.share + '%' }"></i></div>
            </div>
          </div>
          <div v-if="platformVerticalUnmatched.length" class="matrix-unmatched">
            <span v-for="item in platformVerticalUnmatched" :key="item.name">{{ item.name }} ￥{{ item.revenue.toLocaleString() }}</span>
          </div>
        </div>

        <div class="department-grid">
          <div class="dept-panel podium-panel">
          <div class="dept-panel-title">账号贡献颁奖台</div>
            <div class="dept-podium" v-if="accountPodiumRows.length">
              <div class="dept-podium-stage">
                <img :src="podiumRankImage" alt="" />
                <div
                  v-for="item in accountPodiumRows.slice(0, 3)"
                  :key="'podium-' + item.name"
                  class="podium-nameplate"
                  :class="'rank-' + item.rank">
                  <strong :title="item.name">{{ item.shortName }}</strong>
                  <span>￥{{ item.revenue.toLocaleString() }}</span>
                </div>
                <div class="podium-static-name bottom-left">曹媛</div>
                <div class="podium-static-name bottom-center">登魁</div>
                <div class="podium-static-name bottom-right">鸿霆</div>
              </div>
              <div class="podium-mini-rank">
                <div v-for="item in accountPodiumRows.slice(3, 10)" :key="item.name" class="podium-mini-row">
                  <b>#{{ item.rank }}</b>
                  <span :title="item.name">{{ item.name }}</span>
                  <em>￥{{ item.revenue.toLocaleString() }}</em>
                  <small>{{ item.commercialCount }}单</small>
                  <i><u :style="{ width: item.width + '%' }"></u></i>
                </div>
              </div>
            </div>
            <div v-else class="legend-empty">暂无数据</div>
          </div>

          <div class="dept-panel">
            <div class="dept-panel-title">小组贡献排行</div>
            <div class="dept-ranking">
              <div v-for="item in groupPerformance" :key="item.group" class="dept-rank-row">
                <div class="rank-main">
                  <strong>{{ item.group }}</strong>
                  <span>{{ item.commercialOrderCount }}单 / {{ item.projects }}个一口价项目 / 毛利率{{ item.marginRate }}%</span>
                </div>
                <div class="rank-money">￥{{ item.revenue.toLocaleString() }}</div>
                <div class="rank-bar"><i :style="{ width: item.pct + '%' }"></i></div>
              </div>
            </div>
          </div>

          <div class="dept-panel">
            <div class="dept-panel-title">平台流水结构</div>
            <div class="dept-chip-list">
              <div v-for="(item, i) in platformPerformance" :key="item.name" class="dept-chip-row">
                <span class="legend-dot" :style="{ background: bizColors[i % bizColors.length] }"></span>
                <strong>{{ item.name }}</strong>
                <em>{{ item.share }}%</em>
                <span>￥{{ item.revenue.toLocaleString() }}</span>
              </div>
              <div v-if="platformPerformance.length === 0" class="legend-empty">暂无数据</div>
            </div>
          </div>

          <div class="dept-panel">
            <div class="dept-panel-title">业务类型分布</div>
            <div class="dept-chip-list">
              <div v-for="(item, i) in categoryPerformance" :key="item.name" class="dept-chip-row">
                <span class="legend-dot" :style="{ background: deptPalette[i % deptPalette.length] }"></span>
                <strong>{{ item.name }}</strong>
                <em>{{ item.share }}%</em>
                <span>￥{{ item.revenue.toLocaleString() }}</span>
              </div>
              <div v-if="categoryPerformance.length === 0" class="legend-empty">暂无数据</div>
            </div>
          </div>

          <div class="dept-panel dept-list-panel">
            <div class="dept-panel-title">项目流水 Top 8</div>
            <div class="dept-project-grid">
              <div v-for="item in projectRanking" :key="item.name" class="dept-project-row">
                <span class="project-title" :title="item.name">{{ item.name }}</span>
                <span>{{ item.count }}条</span>
                <strong>￥{{ item.revenue.toLocaleString() }}</strong>
                <div class="rank-bar"><i :style="{ width: item.pct + '%' }"></i></div>
              </div>
              <div v-if="projectRanking.length === 0" class="legend-empty">暂无数据</div>
            </div>
          </div>

          <div class="dept-panel dept-list-panel">
            <div class="dept-panel-title">账号流水 / 商单 Top 10</div>
            <div class="dept-account-grid">
              <div v-for="item in accountRanking" :key="item.name" class="dept-account-row">
                <strong :title="item.name">{{ item.name }}</strong>
                <span>{{ item.group || '未分组' }} · {{ item.commercialCount }}单</span>
                <em>￥{{ item.revenue.toLocaleString() }}</em>
              </div>
              <div v-if="accountRanking.length === 0" class="legend-empty">暂无数据</div>
            </div>
          </div>
        </div>
      </template>
    </div>

    <template v-else>
    <div class="kpi-grid">
      <div class="kpi-card kpi-goal">
        <div class="kpi-ring" :style="{ '--kpi-rate': Math.min(profitSummary.rate, 100) + '%' }">
          <span>{{ profitSummary.rate }}%</span>
        </div>
        <div class="kpi-main">
          <span class="kpi-label">目标完成率</span>
          <strong>￥{{ profitSummary.margin.toLocaleString() }}</strong>
          <em>目标 ￥{{ profitSummary.target.toLocaleString() }}，还差 ￥{{ profitGap.toLocaleString() }}</em>
        </div>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">总流水</span>
        <strong>￥{{ profitSummary.total.toLocaleString() }}</strong>
        <em>当前筛选 {{ profitSummary.count }} 条记录</em>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">平均毛利率</span>
        <strong>{{ marginRate }}%</strong>
        <em>毛利 / 流水</em>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">账号商单条数</span>
        <strong>{{ accountOrderSummary.totalOrders }}</strong>
        <em>{{ accountOrderSummary.accountCount }} 个账号有商单</em>
      </div>
    </div>

    <div class="history-compare-strip">
      <article v-for="card in historyComparison.cards" :key="'group-' + card.key">
        <span>{{ card.label }}</span>
        <strong>{{ card.value }}</strong>
        <em>{{ card.note }}</em>
      </article>
    </div>
    <div class="history-compare-note">环比/同比按当前组账号集合对齐历史数据；账号跨组时跟账号走。</div>

    <div class="ops-grid">
      <!-- Card 1: 环形图 - 各业务占比 -->
      <div class="ops-card">
        <div class="card-title">📊 {{ currentGroupLabel }} 业务占比</div>
        <div class="donut-wrap distribution-wrap">
          <div class="donut-center">
            <div class="donut-pct">{{ profitSummary.rate }}%</div>
            <div class="donut-label">完成率</div>
          </div>
          <div class="donut-legend distribution-list">
            <div v-for="(item, i) in bizBreakdown" :key="item.type" class="legend-item">
              <span class="legend-dot" :style="{ background: bizColors[i % bizColors.length] }"></span>
              <span class="legend-type">{{ item.type }}<small>{{ item.count }}条</small></span>
              <span class="legend-pct">￥{{ Math.round(item.amount).toLocaleString() }} · {{ item.pct }}%</span>
              <span class="legend-bar"><i :style="{ width: item.pct + '%', background: bizColors[i % bizColors.length] }"></i></span>
            </div>
            <div v-if="bizBreakdown.length === 0" class="legend-empty">暂无数据</div>
          </div>
        </div>
        <div class="rule-note"><span>⚠️</span>按流水记录里的平台 / 产品线 / 类型归类；未标产品线需要补“游戏/非游”</div>
      </div>

      <!-- Card 2: 账号流水 -->
      <div class="ops-card">
        <div class="card-title">👤 {{ currentGroupLabel }} 账号流水 / 商单条数</div>
        <div class="account-list">
          <div v-for="(item, i) in accountBreakdown" :key="item.account" class="account-row">
            <span class="account-name">{{ item.account }}</span>
            <span class="account-count">{{ item.commercialCount }}单</span>
            <span class="account-amount">￥{{ item.amount.toLocaleString() }}</span>
            <span class="account-compare">
              <em :class="compareClass(item.momRate)">环 {{ item.momLabel }}</em>
              <em :class="compareClass(item.yoyRate)">同 {{ item.yoyLabel }}</em>
            </span>
            <span class="account-bar"><i :style="{ width: item.pct + '%' }"></i></span>
          </div>
          <div v-if="accountBreakdown.length === 0" class="account-empty">暂无数据</div>
        </div>
      </div>

      <!-- Card 3: 数据表格 + 毛利概览 -->
      <div class="ops-card wide">
        <div class="card-title">📋 流水记录 <span class="card-sub">（本地数据库）</span></div>
        <div v-if="loadingProfit" class="loading-text">加载中...</div>
        <div v-else-if="profitSummary">
          <!-- 紧凑的一行统计 + 进度条 -->
          <div class="summary-inline">
            <span class="inline-item">毛利目标 <em>￥{{ profitSummary.target.toLocaleString() }}</em></span>
            <span class="inline-item">当前毛利 <em class="accent">￥{{ profitSummary.margin.toLocaleString() }}</em></span>
            <span class="inline-item">总流水 <em>￥{{ profitSummary.total.toLocaleString() }}</em></span>
            <span class="inline-item">一口价项目数 <em>{{ profitProjectCount }}个</em></span>
            <span class="inline-item">账号商单 <em>{{ accountOrderSummary.totalOrders }}单</em></span>
            <span class="inline-item">类型 <em>一口价{{ groupBusinessSummary.onePrice }} / 非一口价{{ groupBusinessSummary.nonOnePrice }}</em></span>
            <span class="inline-item">执行 <em>已{{ groupBusinessSummary.published }} / 未{{ groupBusinessSummary.unpublished }} / 撤{{ groupBusinessSummary.cancelled }}</em></span>
          </div>
          <div class="progress-bar-wrap" style="margin:12px 0;">
            <div class="progress-bar">
              <div class="progress-fill" :style="{ width: Math.min(profitSummary.rate, 100) + '%' }"></div>
            </div>
            <span class="progress-label">完成率 {{ profitSummary.rate }}% / 100%</span>
          </div>
          <!-- 数据表格 -->
          <div v-if="sortedItems.length" class="profit-table">
            <div class="pt-head">
              <label class="table-filter-cell"><span>项目</span><input v-model.trim="groupTableFilters.project" placeholder="筛项目" /></label>
              <label class="table-filter-cell"><span>账号</span><input v-model.trim="groupTableFilters.account" placeholder="筛账号" /></label>
              <label class="table-filter-cell"><span>类型</span><select v-model="groupTableFilters.priceMode"><option value="">全部</option><option value="onePrice">一口价</option><option value="nonOnePrice">非一口价</option></select></label>
              <label class="table-filter-cell"><span>平台</span><select v-model="groupTableFilters.platform"><option value="">全部</option><option v-for="platform in groupTablePlatformOptions" :key="'group-head-platform-' + platform" :value="platform">{{ platform }}</option></select></label>
              <label class="table-filter-cell"><span>流水</span><input v-model.trim="groupTableFilters.revenueMin" placeholder="最低" inputmode="numeric" /></label>
              <label class="table-filter-cell"><span>毛利</span><input v-model.trim="groupTableFilters.marginMin" placeholder="最低" inputmode="numeric" /></label>
              <label class="table-filter-cell"><span>执行</span><select v-model="groupTableFilters.publishStatus"><option value="">全部</option><option value="published">已执行</option><option value="unpublished">未执行</option><option value="cancelled">撤单</option></select></label>
              <label class="table-filter-cell"><span>发布链接</span><select v-model="groupTableFilters.linkState"><option value="">全部</option><option value="has">有链接</option><option value="empty">无链接</option></select></label>
              <span class="table-filter-actions"><button class="btn-op btn-edit" type="button" @click="clearGroupTableFilters">清空</button></span>
            </div>
            <div v-for="item in sortedItems" :key="item.id" class="pt-row editable-row" :class="{ saving: quickSavingIds.has(item.id) }">
              <span class="proj-name" :title="item.项目"><input class="grid-edit" v-model="item.项目" placeholder="未命名项目" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
              <span class="account-name"><input class="grid-edit" v-model="item.账号" placeholder="账号" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
              <span class="type-cell">
                <select class="grid-edit" v-model="item.类型" @change="saveQuickEdit(item)">
                  <option v-for="type in PROFIT_BUSINESS_TYPES" :key="'group-row-type-' + type" :value="type">{{ type }}</option>
                </select>
              </span>
              <span>
                <select class="grid-edit" v-model="item.平台" @change="saveQuickEdit(item)">
                  <option v-for="platform in PROFIT_PLATFORM_OPTIONS" :key="'group-row-platform-' + platform" :value="platform">{{ platform }}</option>
                </select>
              </span>
              <span><input class="grid-edit amount-input" type="number" v-model.number="item.费用" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
              <span><input class="grid-edit amount-input accent" type="number" v-model.number="item.毛利" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
              <label class="execution-check" :class="{ done: normalizeExecutionStatus(item.执行状态, item) === '已发布', cancelled: normalizeExecutionStatus(item.执行状态, item) === '撤单' }">
                <input type="checkbox" :checked="normalizeExecutionStatus(item.执行状态, item) === '已发布'" :disabled="normalizeExecutionStatus(item.执行状态, item) === '撤单'" @change="toggleProfitExecution(item, $event.target.checked)" />
                <span>{{ normalizeExecutionStatus(item.执行状态, item) === '撤单' ? '已撤单' : (normalizeExecutionStatus(item.执行状态, item) === '已发布' ? '已执行' : '未执行') }}</span>
              </label>
              <span><input class="grid-edit link-edit compact" v-model="item.链接" placeholder="发布链接" @change="saveQuickEdit(item)" @keyup.enter="$event.target.blur()" /></span>
              <span class="pt-actions">
                <button v-if="item.链接" class="btn-op btn-link" @click="openProfitLink(item.链接)">打开</button>
                <button class="btn-op btn-edit" @click="openEditModal(item)">✏️</button>
                <button class="btn-op btn-del" @click="deleteItem(item.id)">🗑️</button>
              </span>
            </div>
          </div>
          <div v-else class="loading-text"><span>暂无数据，请从下方录入</span></div>
          <div class="table-actions">
            <button class="btn btn-ghost btn-sm" @click="loadProfitData">🔄 刷新</button>
            <button class="btn btn-ghost btn-sm" style="color:#f87171" @click="clearAll">🗑 清空全部</button>
          </div>
        </div>
      </div>

      <!-- Card 4: 毛利录入 -->
      <div class="ops-card wide">
        <div class="card-title">📝 毛利录入 <span class="card-sub">粘贴信息或拖入Excel → 规则/智能解析 → 写入本地数据库</span></div>
        <div class="import-mode-switch">
          <button class="btn btn-ghost btn-sm" :class="{ active: profitImportMode === 'single' }" @click="profitImportMode = 'single'">当前组导入</button>
          <button class="btn btn-ghost btn-sm" :class="{ active: profitImportMode === 'total' }" @click="profitImportMode = 'total'">总表导入</button>
          <button class="btn btn-primary btn-sm" @click="openCreateModal">手动新增</button>
          <button class="btn btn-ghost btn-sm" :disabled="feishuPulling" @click="pullCurrentProfitsFromWecom">{{ feishuPulling ? '拉取中...' : '拉取企微表' }}</button>
        </div>
        <button class="entry-toggle" @click="entryExpanded = !entryExpanded">
          <strong>录入流水 / 导入 Excel</strong>
          <span>{{ entryExpanded ? '收起' : '展开录入' }}</span>
        </button>
        <div v-if="entryExpanded" class="profit-input-area">
          <div class="pi-col">
            <div class="pi-label">📋 文本粘贴</div>
            <textarea v-model="profitText" class="inp pi-textarea" rows="5" placeholder="粘贴确认信息，如：&#10;逆水寒96条素材代做，16218元合计&#10;天机妹 逆水寒 3500元 5月"></textarea>
            <div class="parse-actions">
              <button class="btn btn-primary" :disabled="profitParsing" @click="parseProfitTextRule">{{ profitParsing && profitParseMode === 'rule' ? '规则解析中...' : '规则解析' }}</button>
            </div>
          </div>
          <div class="pi-col">
            <div class="pi-label">📊 Excel拖入</div>
            <div class="drop-zone" :class="{ 'drag-over': profitDragOver }"
              @dragover.prevent="profitDragOver=true"
              @dragleave="profitDragOver=false"
              @drop.prevent="onProfitDrop">
              <div class="dz-icon">📁</div>
              <div class="dz-text">拖入Excel文件到这里</div>
              <div class="dz-hint">或点击选择文件</div>
              <input type="file" accept=".xlsx,.xls" class="dz-input" @change="onProfitFileChange" />
            </div>
            <div v-if="profitFileName" class="dz-filename">📄 {{ profitFileName }}</div>
          </div>
        </div>
        <div v-if="parsedRecords.length" class="parsed-preview">
          <div class="pp-head">
            <span>组别</span><span>账号</span><span>项目</span><span>平台</span><span>流水</span><span>毛利</span><span>档期</span><span>备注</span>
          </div>
          <div v-for="(r,i) in parsedRecords" :key="i" class="pp-row">
            <span>{{ r.grp || currentGroupLabel }}</span>
            <span>{{ r.account }}</span>
            <span>{{ r.project }}</span>
            <span>{{ r.platform }}</span>
            <span class="fee">￥{{ Number(r.fee || 0).toLocaleString() }}</span>
            <span class="fee accent">￥{{ Number(r.margin || 0).toLocaleString() }}</span>
            <span>{{ r.schedule }}</span>
            <span>{{ r.note }}</span>
          </div>
          <div class="pp-actions">
            <button class="btn btn-primary" :disabled="profitWriting" @click="writeParsedRecords">{{ profitWriting ? '写入中...' : (profitImportMode === 'total' ? '🔁 同步数据库（' + parsedRecords.length + '条）' : '📤 写入数据库（' + parsedRecords.length + '条）') }}</button>
            <button class="btn btn-ghost btn-sm" @click="parsedRecords=[]">取消</button>
          </div>
        </div>
        <div v-if="parsedError" class="parsed-error">{{ parsedError }}</div>
      </div>
    </div>
    </template>

    <!-- 修改记录弹窗 -->
    <div v-if="editModal.show && !isDataManageView" class="modal-mask" @click.self="closeEditModal">
      <div class="modal-box">
        <div class="modal-title">📝 {{ editModal.mode === 'create' ? '新增流水记录' : '修改流水记录' }}</div>
        <div class="modal-form">
          <div class="mf-row"><label>归属组</label>
            <select class="inp" v-model="editModal.data.组别">
              <option v-for="group in GROUPS" :key="group.id" :value="group.label">{{ group.label }}</option>
            </select>
          </div>
          <div class="mf-row"><label>账号</label><input class="inp" v-model="editModal.data.账号" placeholder="账号 / 素材 / 平台收益"></div>
          <div class="mf-row"><label>产品/项目</label><input class="inp" v-model="editModal.data.项目" placeholder="产品或项目名"></div>
          <div class="mf-row"><label>业务口径</label>
            <select class="inp" v-model="editModal.data.类型">
              <option v-for="type in PROFIT_BUSINESS_TYPES" :key="type" :value="type">{{ type }}</option>
            </select>
          </div>
          <div class="mf-row"><label>游戏/非游</label>
            <select class="inp" v-model="editModal.data.产品线">
              <option value="">未填写</option>
              <option value="游戏">游戏</option>
              <option value="非游">非游</option>
            </select>
          </div>
          <div class="mf-row"><label>平台</label>
            <select class="inp" v-model="editModal.data.平台">
              <option v-for="platform in PROFIT_PLATFORM_OPTIONS" :key="platform" :value="platform">{{ platform }}</option>
            </select>
          </div>
          <div class="mf-row"><label>档期</label><input class="inp" v-model="editModal.data.档期"></div>
          <div class="mf-row"><label>下单金额（元）</label><input class="inp" type="number" v-model.number="editModal.data.下单金额"></div>
          <div class="mf-row"><label>返点金额（元）</label><input class="inp" type="number" v-model.number="editModal.data.返点金额"></div>
          <div class="mf-row"><label>最终合作价/流水（元）</label><input class="inp" type="number" v-model.number="editModal.data.费用" @input="syncManualFinancials"></div>
          <div class="mf-row"><label>预估毛利（元）</label><input class="inp" type="number" v-model.number="editModal.data.毛利" @input="syncManualFinancials"></div>
          <div class="mf-row"><label>来源</label>
            <select class="inp" v-model="editModal.data.来源">
              <option value="manual">手动录入</option>
              <option value="ai">AI解析</option>
              <option value="excel">Excel导入</option>
            </select>
          </div>
          <label class="mf-check">
            <input type="checkbox" v-model="editModal.data.内部分成" @change="syncInternalSplitDefaults">
            <span>内部代做分成</span>
          </label>
          <div class="mf-row"><label>执行状态</label>
            <select class="inp" v-model="editModal.data.执行状态" @change="syncPublishStatusFromExecution(editModal.data)">
              <option v-for="status in PROFIT_STATUS_OPTIONS" :key="'modal-status-' + status" :value="status">{{ status }}</option>
            </select>
          </div>
          <div class="mf-split-grid">
            <label><span>发布日期</span><input class="inp" v-model="editModal.data.发布日期" placeholder="例如 2026-06-10"></label>
            <label><span>发布链接</span><input class="inp" v-model="editModal.data.链接" placeholder="粘贴链接，表格只显示打开按钮"></label>
          </div>
          <div class="mf-split-grid">
            <label><span>锁档日期</span><input class="inp" v-model="editModal.data.锁档日期" placeholder="例如 2026-06-10"></label>
            <label><span>原ID</span><input class="inp" v-model="editModal.data.原ID" placeholder="源表原ID"></label>
            <label><span>单号</span><input class="inp" v-model="editModal.data.单号" placeholder="单号"></label>
            <label><span>CRM单号</span><input class="inp" v-model="editModal.data.CRM单号" placeholder="CRM单号"></label>
          </div>
          <div v-if="editModal.data.内部分成" class="mf-split-grid">
            <label><span>原组</span>
              <select class="inp" v-model="editModal.data.原组">
                <option v-for="group in GROUPS" :key="'origin-' + group.id" :value="group.label">{{ group.label }}</option>
              </select>
            </label>
            <label><span>代做组</span>
              <select class="inp" v-model="editModal.data.代做组">
                <option value="">请选择代做组</option>
                <option v-for="group in GROUPS" :key="'producer-' + group.id" :value="group.label">{{ group.label }}</option>
              </select>
            </label>
            <label><span>原组比例 %</span><input class="inp" type="number" min="0" max="100" v-model.number="editModal.data.原组比例"></label>
            <label><span>代做比例 %</span><input class="inp" type="number" min="0" max="100" v-model.number="editModal.data.代做比例"></label>
          </div>
          <div class="mf-row"><label>备注</label><input class="inp" v-model="editModal.data.备注"></div>
        </div>
        <div class="modal-actions">
          <button class="btn btn-primary" @click="doEditRecord">{{ editModal.mode === 'create' ? '新增' : '保存' }}</button>
          <button class="btn btn-ghost btn-sm" @click="closeEditModal">取消</button>
        </div>
      </div>
    </div>

    <!-- AI Chat Modal -->
    <div v-if="aiChat.show" class="modal-mask" @click.self="aiChat.show=false">
      <div class="modal-box ai-chat-modal">
        <div class="modal-title">🤖 AI 数据分析</div>
        <div class="ai-chat-intro">
          当前数据：{{ currentGroupLabel }} {{ selectedYear }}年{{ selectedMonth ? selectedMonth + '月' : '全部月份' }}，
          共 {{ filteredItems.length }} 条记录，
          毛利 ￥{{ filteredItems.reduce((s,i) => s+(Number(i.毛利)||0), 0).toLocaleString() }}
        </div>
        <div class="ai-chat-history" ref="aiChatHistory">
          <div v-for="(msg, i) in aiChat.history" :key="i" class="chat-msg" :class="msg.role">
            <div class="chat-bubble">{{ msg.content }}</div>
          </div>
        </div>
        <div class="ai-chat-input">
          <input class="inp" v-model="aiChat.input" :placeholder="isDepartmentView ? '问我关于部门总览的数据...' : '问我关于这个组的数据...'" @keyup.enter="sendAiChat">
          <button class="btn btn-primary btn-sm" @click="sendAiChat" :disabled="aiChat.sending">{{ aiChat.sending ? '分析中...' : '发送' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import {
  addProfit,
  deleteProfitStrategyItem,
  deleteProfit,
  listProfitStrategyItems,
  listProfitTargets,
  listProfits,
  parseProfitFile,
  parseProfitText as parseProfitInput,
  pullProfitsFromWecom,
  saveProfitTarget as saveProfitTargetRemote,
  saveProfitStrategyItem as saveProfitStrategyItemRemote,
  syncProfitRecords,
  updateProfit
} from '../api/profit'
import { GROUPS, GROUP_TARGETS, PROFIT_BUSINESS_TYPES, PROFIT_PLATFORM_OPTIONS, PROFIT_RATES, PROFIT_TYPE_LABELS } from './ops/constants'
import { arrayBufferToBase64, calcMargin, toProfitRow } from './ops/utils'
import { parseProfitConfirmationText } from './ops/profitTextRules.mjs'
import { callMiniMaxChat, getCurrentAuthUser } from '../api/client'
import { useConfirm } from '../composables/useConfirm'
import { useToast } from '../composables/useToast'
import podiumRankImage from '../assets/account-data/podium-rank-filled.png'

const confirmAction = useConfirm()
const { showToast } = useToast()

const DATA_MANAGE_EXPORT_FIELDS = [
  { key: '锁档日期', label: '太闽锁档日期' },
  { key: '档期', label: '锁定档期' },
  { key: '发布日期', label: '实际发布日期' },
  { key: '原ID', label: '原ID' },
  { key: '类型', label: '产品' },
  { key: '产品线', label: '游戏/非游' },
  { key: '单号', label: '单号' },
  { key: '平台', label: '平台' },
  { key: '组别', label: '部门' },
  { key: '账号', label: '账号' },
  { key: '项目', label: '投放产品' },
  { key: '链接', label: '链接' },
  { key: '下单金额', label: '下单金额' },
  { key: '返点金额', label: '返点金额' },
  { key: '最终合作价', label: '最终合作价格' },
  { key: '备注', label: '说明' },
  { key: 'CRM单号', label: 'CRM单号' },
  { key: '本地ID', label: '本地ID' },
  { key: '来源', label: '来源' },
  { key: '执行状态', label: '执行状态' },
  { key: '是否发布', label: '是否发布' },
  { key: '费用', label: '流水' },
  { key: '毛利', label: '毛利' },
  { key: '毛利率', label: '毛利率' },
  { key: '预估毛利', label: '毛利预估' },
  { key: '内部分成', label: '内部分成' },
  { key: '原组', label: '原组' },
  { key: '代做组', label: '代做组' },
  { key: '原组比例', label: '原组比例' },
  { key: '代做比例', label: '代做比例' }
]
const DEFAULT_EXPORT_FIELD_KEYS = [
  '锁档日期',
  '档期',
  '发布日期',
  '原ID',
  '类型',
  '产品线',
  '单号',
  '平台',
  '组别',
  '账号',
  '项目',
  '链接',
  '下单金额',
  '返点金额',
  '最终合作价',
  '备注',
  'CRM单号'
]
const PROFIT_STATUS_OPTIONS = ['未发布', '已发布', '撤单']

function getTypeClass(type) {
  const t = type || '一口价'
  if (t.includes('一口价') || t.includes('直播')) return 'type-yijia'
  if (t.includes('非保底') || t.includes('CPI') || t.includes('CPA')) return 'type-non-one-price'
  if (t.includes('流量激励')) return 'type-liuliang'
  if (t.includes('短视频')) return 'type-duan'
  if (t.includes('星广')) return 'type-xingguang'
  if (t.includes('内部')) return 'type-neibu'
  if (t.includes('素材')) return 'type-sucai'
  return 'type-default'
}

function openProfitLink(rawLink) {
  const link = String(rawLink || '').trim()
  if (!link || /^(未发|未发布|待发|延期|无|暂无|未上线)$/i.test(link)) return
  const url = /^https?:\/\//i.test(link) ? link : `https://${link}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

function normalizePublishLink(value) {
  const text = String(value || '').trim()
  if (!text || /^(未发|未发布|待发|延期|撤单|撤销|取消|无|暂无|未上线)$/i.test(text)) return ''
  return text
}

function normalizeExecutionStatus(value, draft = {}) {
  const text = String(value || '').trim()
  if (PROFIT_STATUS_OPTIONS.includes(text)) return text
  if (/撤单|撤销|取消/.test(text)) return '撤单'
  if (/已完成|完成|结案|执行完成/.test(text)) return '已发布'
  if (/未发布|未发|待发|延期|取消|否|false|0/i.test(text)) return '未发布'
  if (/^(已发布|已发|发布|上线|已上线|是|true|1)$/i.test(text)) return '已发布'
  if (draft.是否发布) return '已发布'
  if (draft.发布日期 || normalizePublishLink(draft.链接)) return '已发布'
  return '未发布'
}

function isExecutionPublished(status) {
  return normalizeExecutionStatus(status) === '已发布'
}

function isExecutionCancelled(status, draft = {}) {
  return normalizeExecutionStatus(status, draft) === '撤单'
}

function syncPublishStatusFromExecution(draft) {
  if (!draft) return
  draft.执行状态 = normalizeExecutionStatus(draft.执行状态, draft)
  draft.是否发布 = isExecutionPublished(draft.执行状态)
}

function isOnePriceBusiness(item) {
  const type = String(item?.类型 || '').trim()
  if (type) return /一口价/.test(type) && !/非一口价/.test(type)
  const platform = String(item?.平台 || '').trim()
  if (/非一口价/.test(platform)) return false
  return true
}

function profitProjectName(item) {
  return String(item?.项目 || item?.project || item?.投放产品 || item?.产品 || '').trim()
}

function makeBusinessSummary(items) {
  const rows = items || []
  const activeRows = excludeCancelledRecords(rows)
  const published = rows.filter(item => normalizeExecutionStatus(item.执行状态, item) === '已发布').length
  const unpublished = rows.filter(item => normalizeExecutionStatus(item.执行状态, item) === '未发布').length
  const cancelled = rows.filter(item => isExecutionCancelled(item.执行状态, item)).length
  const onePrice = activeRows.filter(isOnePriceBusiness).length
  return {
    onePrice,
    nonOnePrice: Math.max(0, activeRows.length - onePrice),
    published,
    unpublished,
    cancelled
  }
}

function normalizeGroupKey(value) {
  return String(value || '')
    .trim()
    .replace(/\u5185\u5bb9/g, '')
    .replace(/\u7ec4/g, '')
    .replace(/\u90e8/g, '')
}

function resolveCurrentUserGroup() {
  const user = getCurrentAuthUser()
  if (!user) return null

  const groupText = String(user.group_name || user.groupName || user.group || '').trim()
  if (groupText) {
    const groupKey = normalizeGroupKey(groupText)
    const matchedByGroup = GROUPS.find(group => {
      return group.label === groupText
        || String(group.id) === groupText
        || normalizeGroupKey(group.label) === groupKey
    })
    if (matchedByGroup) return matchedByGroup
  }

  const userName = String(user.real_name || user.display_name || user.username || '').trim()
  return GROUPS.find(group => (group.members || []).includes(userName)) || null
}

const initialUserGroup = resolveCurrentUserGroup()
const activeGroup = ref(initialUserGroup?.id || GROUPS[0]?.id || 1)
const currentGroupLabel = computed(() => isDepartmentView.value ? '部门总览' : (GROUPS.find(g => g.id === activeGroup.value)?.label || ''))

// Year/Month filter
const currentYear = new Date().getFullYear()
const selectedYear = ref(currentYear)
const selectedMonth = ref(new Date().getMonth() + 1)
const availableYears = [currentYear, currentYear - 1, currentYear - 2]
const profitTargets = ref(loadProfitTargets())
const targetDraft = ref(0)
const strategyItems = ref([])
const strategyLoading = ref(false)
const strategySaving = ref(false)
const strategyExpanded = ref(false)
const newStrategyText = ref('')
let strategyLoadToken = 0
const strategyCompletedCount = computed(() => strategyItems.value.filter(item => item.completed).length)
const departmentTargetDraft = reactive({
  revenue: 0,
  margin: 0
})
const profitTargetsLoaded = ref(false)
const profitImportMode = ref('single')
const isDepartmentView = ref(!initialUserGroup)
const isDataManageView = ref(false)
const dataManagePanel = ref('')
const deptImport = reactive({
  parsing: false,
  fileName: ''
})
const dataManageFilters = reactive({
  group: '',
  account: '',
  keyword: '',
  platform: '',
  type: '',
  priceMode: '',
  productLine: '',
  publishStatus: '',
  schedule: '',
  releaseDate: '',
  linkState: '',
  source: '',
  revenueMin: '',
  revenueMax: '',
  marginMin: '',
  marginMax: '',
  sortBy: 'created_desc'
})
const groupTableFilters = reactive({
  project: '',
  account: '',
  platform: '',
  priceMode: '',
  publishStatus: '',
  linkState: '',
  revenueMin: '',
  marginMin: ''
})
const exportFieldSelection = reactive(
  Object.fromEntries(DATA_MANAGE_EXPORT_FIELDS.map(field => [field.key, DEFAULT_EXPORT_FIELD_KEYS.includes(field.key)]))
)

function targetKey(groupId = activeGroup.value, year = selectedYear.value, month = selectedMonth.value) {
  return `${groupId}:${year}:${month || 'all'}`
}

function departmentTargetKey(year = selectedYear.value, month = selectedMonth.value) {
  return `department:${year}:${month || 'all'}`
}

function normalizeTargetEntry(value) {
  if (value && typeof value === 'object') {
    const margin = Number(value.marginTarget ?? value.target ?? value.margin ?? 0) || 0
    const revenue = Number(value.revenueTarget ?? value.revenue ?? 0) || 0
    return { target: margin, marginTarget: margin, revenueTarget: revenue }
  }
  const margin = Number(value) || 0
  return { target: margin, marginTarget: margin, revenueTarget: 0 }
}

function marginTargetValue(value) {
  return normalizeTargetEntry(value).marginTarget
}

function revenueTargetValue(value) {
  return normalizeTargetEntry(value).revenueTarget
}

function loadProfitTargets() {
  try {
    const raw = localStorage.getItem('usagi_profit_targets')
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function persistProfitTargets() {
  try {
    localStorage.setItem('usagi_profit_targets', JSON.stringify(profitTargets.value))
  } catch {}
}

async function loadRemoteProfitTargets() {
  try {
    const data = await listProfitTargets()
    if (data && data.targets && typeof data.targets === 'object') {
      profitTargets.value = { ...profitTargets.value, ...data.targets }
      if (data.detailTargets && typeof data.detailTargets === 'object') {
        profitTargets.value = { ...profitTargets.value, ...data.detailTargets }
      }
      persistProfitTargets()
      syncTargetDraft()
    }
  } catch (e) {
    console.warn('[ops] load profit targets failed', e)
  } finally {
    profitTargetsLoaded.value = true
  }
}

function currentProfitTarget() {
  const value = profitTargets.value[targetKey()]
  if (value !== undefined && value !== null && value !== '') return marginTargetValue(value)
  return GROUP_TARGETS[activeGroup.value] || 0
}

function currentDepartmentTargets() {
  const value = profitTargets.value[departmentTargetKey()]
  return normalizeTargetEntry(value)
}

function syncTargetDraft() {
  targetDraft.value = currentProfitTarget()
  const departmentTargets = currentDepartmentTargets()
  departmentTargetDraft.revenue = revenueTargetValue(departmentTargets)
  departmentTargetDraft.margin = marginTargetValue(departmentTargets)
}

async function saveProfitTarget() {
  const value = Math.max(0, Number(targetDraft.value) || 0)
  targetDraft.value = value
  const key = targetKey()
  profitTargets.value = {
    ...profitTargets.value,
    [key]: value
  }
  persistProfitTargets()
  try {
    await saveProfitTargetRemote({
      groupId: activeGroup.value,
      year: selectedYear.value,
      month: selectedMonth.value || 'all',
      target: value
    })
    showToast('毛利目标已同步保存', 'success')
  } catch (e) {
    showToast('毛利目标已先保存到本机，后端同步失败：' + (e.message || e), 'error')
  }
}

async function saveDepartmentTargets() {
  const revenue = Math.max(0, Number(departmentTargetDraft.revenue) || 0)
  const margin = Math.max(0, Number(departmentTargetDraft.margin) || 0)
  departmentTargetDraft.revenue = revenue
  departmentTargetDraft.margin = margin
  const key = departmentTargetKey()
  profitTargets.value = {
    ...profitTargets.value,
    [key]: {
      target: margin,
      marginTarget: margin,
      revenueTarget: revenue
    }
  }
  persistProfitTargets()
  try {
    await saveProfitTargetRemote({
      groupId: 'department',
      year: selectedYear.value,
      month: selectedMonth.value || 'all',
      target: margin,
      marginTarget: margin,
      revenueTarget: revenue
    })
    showToast('部门目标已同步保存', 'success')
  } catch (e) {
    showToast('部门目标已先保存到本机，后端同步失败：' + (e.message || e), 'error')
  }
}

function onFilterChange() {
  const previousYear = onFilterChange.lastYear || selectedYear.value
  syncTargetDraft()
  if (Number(previousYear) !== Number(selectedYear.value)) {
    departmentLoaded.value = false
    GROUPS.forEach(group => {
      profitLoadedGroups[group.id] = false
      groupData[group.id] = []
    })
    if (isDepartmentView.value || isDataManageView.value) loadDepartmentData()
    else loadProfitData()
  }
  onFilterChange.lastYear = selectedYear.value
  if (!isDepartmentView.value && !isDataManageView.value) loadStrategyItems()
}
onFilterChange.lastYear = selectedYear.value

async function switchDepartment() {
  isDataManageView.value = false
  isDepartmentView.value = true
  loadDepartmentData({ silent: departmentLoaded.value })
}

async function switchGroup(id) {
  isDataManageView.value = false
  isDepartmentView.value = false
  activeGroup.value = id
  syncTargetDraft()
  loadProfitData({ silent: !!profitLoadedGroups[id] })
  loadStrategyItems()
}

async function switchDataManage() {
  isDepartmentView.value = false
  isDataManageView.value = true
  profitImportMode.value = 'total'
  loadDepartmentData({ silent: departmentLoaded.value })
}

function toggleDataManagePanel(panel) {
  dataManagePanel.value = dataManagePanel.value === panel ? '' : panel
}

watch([selectedYear, selectedMonth, activeGroup], syncTargetDraft)

function strategyScopePayload(extra = {}) {
  return {
    grp: currentGroupLabel.value,
    year: Number(selectedYear.value),
    month: Number(selectedMonth.value),
    ...extra
  }
}

async function loadStrategyItems() {
  if (!selectedMonth.value || isDepartmentView.value || isDataManageView.value) {
    strategyItems.value = []
    return
  }
  const token = ++strategyLoadToken
  strategyLoading.value = true
  try {
    const data = await listProfitStrategyItems(strategyScopePayload())
    if (token !== strategyLoadToken) return
    strategyItems.value = (data.items || []).map(item => ({ ...item, completed: Boolean(item.completed) }))
  } catch (e) {
    if (token === strategyLoadToken) showToast('战略事项读取失败：' + (e.message || e), 'error')
  } finally {
    if (token === strategyLoadToken) strategyLoading.value = false
  }
}

async function addStrategyItem() {
  const content = newStrategyText.value.trim()
  if (!content || !selectedMonth.value || strategySaving.value) return
  strategySaving.value = true
  try {
    await saveProfitStrategyItemRemote(strategyScopePayload({
      content,
      completed: false,
      sortOrder: strategyItems.value.length
    }))
    newStrategyText.value = ''
    await loadStrategyItems()
  } catch (e) {
    showToast('战略事项添加失败：' + (e.message || e), 'error')
  } finally {
    strategySaving.value = false
  }
}

async function saveStrategyItem(item) {
  const content = String(item.content || '').trim()
  if (!content) {
    showToast('战略事项不能为空', 'error')
    await loadStrategyItems()
    return
  }
  try {
    await saveProfitStrategyItemRemote(strategyScopePayload({
      id: item.id,
      content,
      completed: Boolean(item.completed),
      sortOrder: item.sort_order || 0
    }))
    item.content = content
  } catch (e) {
    showToast('战略事项保存失败：' + (e.message || e), 'error')
    await loadStrategyItems()
  }
}

async function removeStrategyItem(item) {
  if (!await confirmAction({ title: '删除战略事项', message: '删除后不会再出现在周报中，确认删除吗？', confirmText: '删除' })) return
  try {
    await deleteProfitStrategyItem(strategyScopePayload({ id: item.id }))
    strategyItems.value = strategyItems.value.filter(row => row.id !== item.id)
  } catch (e) {
    showToast('战略事项删除失败：' + (e.message || e), 'error')
  }
}

// ---- calc ----
const calcType = ref('daizuo')
const calcName = ref('')
const calcRevenue = ref(0)
const calcCost = ref(0)
const calcResult = ref(null)
const profitRate = ref('')

function calcProfit() {
  if (!calcRevenue.value || calcRevenue.value <= 0) { showToast('请输入正确的收入金额', 'error'); return }
  profitRate.value = PROFIT_RATES[calcType.value]
  calcResult.value = Math.round(calcRevenue.value * profitRate.value / 100)
  showToast(PROFIT_TYPE_LABELS[calcType.value] + ' ￥' + calcRevenue.value + ' → 毛利 ￥' + calcResult.value, 'success')
}

// ---- 数据按组隔离 ----
function makeKey(gid) { return 'usagi_profit_g' + gid }
function loadLocal(gid) {
  try {
    const raw = localStorage.getItem(makeKey(gid))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}
function saveLocal(gid, items) {
  try { localStorage.setItem(makeKey(gid), JSON.stringify(items)) } catch {}
}
const groupData = reactive(Object.fromEntries(GROUPS.map(g => [g.id, []])))
const profitLoadedGroups = reactive(Object.fromEntries(GROUPS.map(g => [g.id, false])))
const loadingProfit = ref(false)
const departmentItems = ref([])
const departmentLoaded = ref(false)
const loadingDepartment = ref(false)
const currentItems = computed(() => isDepartmentView.value ? departmentItems.value : (groupData[activeGroup.value] || []))

function itemScheduleText(item) {
  return String((item && (item['\u6863\u671f'] || item['\u5997\uff46\u6e6f'] || item.month || item.schedule)) || '')
}

function itemMonthNumber(item) {
  const raw = itemScheduleText(item)
  const monthAfterYear = raw.match(/20\d{2}\s*(?:\u5e74|-|\/|\.)\s*(1[0-2]|0?[1-9])/)
  if (monthAfterYear) return Number(monthAfterYear[1])
  const shortYearMonth = raw.match(/(?:^|[^\d])(\d{2})\s*\.\s*(1[0-2]|0?[1-9])/)
  if (shortYearMonth) return Number(shortYearMonth[2])
  const anyMonth = raw.match(/(?:^|[^\d])(1[0-2]|0?[1-9])\s*(?:\u6708|$)/)
  return anyMonth ? Number(anyMonth[1]) : 0
}

function itemYearNumber(item) {
  const raw = itemScheduleText(item)
  const match = raw.match(/(20\d{2})/)
  if (match) return Number(match[1])
  const shortYear = raw.match(/(?:^|[^\d])(\d{2})\s*\.\s*(1[0-2]|0?[1-9])/)
  if (shortYear) return 2000 + Number(shortYear[1])
  const created = Number(item && (item['\u521b\u5efa\u65f6\u95f4'] || item['\u9352\u6d98\u7f13\u93c3\u5815\u68ff'])) || 0
  if (created) return new Date(created * 1000).getFullYear()
  return currentYear
}

function filterBySelectedPeriod(items, month = selectedMonth.value, year = selectedYear.value) {
  return (items || [])
    .filter(item => !year || itemYearNumber(item) === Number(year))
    .filter(item => !month || itemMonthNumber(item) === Number(month))
}

function splitDepartmentItem(item) {
  if (!item?.内部分成) return [item]
  const originGroup = item.原组 || item.组别
  const producerGroup = item.代做组 || ''
  if (!originGroup || !producerGroup) return [item]
  const originShare = Math.max(0, Math.min(100, Number(item.原组比例) || 30))
  const producerShare = Math.max(0, Math.min(100, Number(item.代做比例) || (100 - originShare)))
  const makePart = (group, share, role) => ({
    ...item,
    id: `${item.id || item.项目}-${role}`,
    组别: group,
    费用: Math.round((Number(item.费用) || 0) * share / 100),
    毛利: Math.round((Number(item.毛利) || 0) * share / 100),
    备注: [item.备注, role === 'origin' ? `原组${share}%` : `代做组${share}%`].filter(Boolean).join('；')
  })
  return [
    makePart(originGroup, originShare, 'origin'),
    makePart(producerGroup, producerShare, 'producer')
  ]
}

const departmentEffectiveItems = computed(() => departmentItems.value.flatMap(splitDepartmentItem))

const dataManageBaseItems = computed(() => filterBySelectedPeriod(departmentItems.value))

const dataManagePlatformOptions = computed(() => uniqueSortedOptions(dataManageBaseItems.value.map(item => item.平台)))
const dataManageTypeOptions = computed(() => uniqueSortedOptions(dataManageBaseItems.value.map(item => item.类型 || '一口价')))
const selectedExportFieldCount = computed(() => selectedExportFields().length)

const dataManageFilteredItems = computed(() => {
  const keyword = normalizeSearchText(dataManageFilters.keyword)
  const account = normalizeSearchText(dataManageFilters.account)
  const schedule = normalizeSearchText(dataManageFilters.schedule)
  const releaseDate = normalizeSearchText(dataManageFilters.releaseDate)
  const revenueMin = dataManageFilters.revenueMin === '' ? null : Number(dataManageFilters.revenueMin)
  const revenueMax = dataManageFilters.revenueMax === '' ? null : Number(dataManageFilters.revenueMax)
  const marginMin = dataManageFilters.marginMin === '' ? null : Number(dataManageFilters.marginMin)
  const marginMax = dataManageFilters.marginMax === '' ? null : Number(dataManageFilters.marginMax)
  const filtered = dataManageBaseItems.value.filter(item => {
    if (dataManageFilters.group && item.组别 !== dataManageFilters.group) return false
    if (dataManageFilters.platform && item.平台 !== dataManageFilters.platform) return false
    if (dataManageFilters.type && (item.类型 || '一口价') !== dataManageFilters.type) return false
    if (dataManageFilters.priceMode === 'onePrice' && !isOnePriceBusiness(item)) return false
    if (dataManageFilters.priceMode === 'nonOnePrice' && isOnePriceBusiness(item)) return false
    const productLine = profitProductLineBucket(item)
    if (dataManageFilters.productLine === 'game' && productLine !== 'game') return false
    if (dataManageFilters.productLine === 'nonGame' && productLine !== 'nonGame') return false
    if (dataManageFilters.productLine === 'unknown' && productLine !== 'unknown') return false
    if (dataManageFilters.source && item.来源 !== dataManageFilters.source) return false
    const executionStatus = normalizeExecutionStatus(item.执行状态, item)
    if (dataManageFilters.publishStatus === 'published' && executionStatus !== '已发布') return false
    if (dataManageFilters.publishStatus === 'unpublished' && executionStatus !== '未发布') return false
    if (dataManageFilters.publishStatus === 'cancelled' && executionStatus !== '撤单') return false
    if (account && !normalizeSearchText([item.账号, item.组别].join(' ')).includes(account)) return false
    if (schedule && !normalizeSearchText(item.档期).includes(schedule)) return false
    if (releaseDate && !normalizeSearchText(item.发布日期).includes(releaseDate)) return false
    if (keyword && !normalizeSearchText([item.项目, item.备注, item.单号, item.链接, item.产品线].join(' ')).includes(keyword)) return false
    const hasLink = !!normalizePublishLink(item.链接)
    if (dataManageFilters.linkState === 'has' && !hasLink) return false
    if (dataManageFilters.linkState === 'empty' && hasLink) return false
    const revenue = Number(item.费用) || 0
    const margin = Number(item.毛利) || 0
    if (revenueMin !== null && revenue < revenueMin) return false
    if (revenueMax !== null && revenue > revenueMax) return false
    if (marginMin !== null && margin < marginMin) return false
    if (marginMax !== null && margin > marginMax) return false
    return true
  })
  return sortDataManageItems(filtered)
})

const dataManageSummary = computed(() => {
  const items = dataManageFilteredItems.value
  // 撤单保留在记录里用于追溯，但不计入流水、毛利和项目口径。
  const accountingItems = excludeCancelledRecords(items)
  const revenue = accountingItems.reduce((sum, item) => sum + (Number(item.费用) || 0), 0)
  const margin = accountingItems.reduce((sum, item) => sum + (Number(item.毛利) || 0), 0)
  const published = items.filter(item => normalizeExecutionStatus(item.执行状态, item) === '已发布').length
  const unpublished = items.filter(item => normalizeExecutionStatus(item.执行状态, item) === '未发布').length
  const cancelled = items.filter(item => isExecutionCancelled(item.执行状态, item)).length
  const onePriceItems = accountingItems.filter(isOnePriceBusiness)
  const nonOnePriceItems = accountingItems.filter(item => !isOnePriceBusiness(item))
  const gameItems = accountingItems.filter(item => profitProductLineBucket(item) === 'game')
  const nonGameItems = accountingItems.filter(item => profitProductLineBucket(item) === 'nonGame')
  const unknownProductLineItems = accountingItems.filter(item => profitProductLineBucket(item) === 'unknown')
  return {
    count: items.length,
    revenue,
    margin,
    published,
    unpublished,
    cancelled,
    avgRevenue: accountingItems.length ? Math.round(revenue / accountingItems.length) : 0,
    avgMargin: accountingItems.length ? Math.round(margin / accountingItems.length) : 0,
    onePrice: onePriceItems.length,
    nonOnePrice: nonOnePriceItems.length,
    onePriceRevenue: onePriceItems.reduce((sum, item) => sum + (Number(item.费用) || 0), 0),
    nonOnePriceRevenue: nonOnePriceItems.reduce((sum, item) => sum + (Number(item.费用) || 0), 0),
    game: gameItems.length,
    nonGame: nonGameItems.length,
    unknownProductLine: unknownProductLineItems.length,
    gameRevenue: gameItems.reduce((sum, item) => sum + (Number(item.费用) || 0), 0),
    nonGameRevenue: nonGameItems.reduce((sum, item) => sum + (Number(item.费用) || 0), 0),
    marginRate: revenue ? Math.round(margin / revenue * 100) : 0
  }
})

// Year/Month filtered items
const filteredItems = computed(() => {
  return filterBySelectedPeriod(currentItems.value)
})

const groupTablePlatformOptions = computed(() => uniqueSortedOptions(filteredItems.value.map(item => item.平台)))

const groupTableFilteredItems = computed(() => {
  const project = normalizeSearchText(groupTableFilters.project)
  const account = normalizeSearchText(groupTableFilters.account)
  const revenueMin = groupTableFilters.revenueMin === '' ? null : Number(groupTableFilters.revenueMin)
  const marginMin = groupTableFilters.marginMin === '' ? null : Number(groupTableFilters.marginMin)
  return filteredItems.value.filter(item => {
    if (project && !normalizeSearchText([item.项目, item.备注, item.单号].join(' ')).includes(project)) return false
    if (account && !normalizeSearchText(item.账号).includes(account)) return false
    if (groupTableFilters.platform && item.平台 !== groupTableFilters.platform) return false
    if (groupTableFilters.priceMode === 'onePrice' && !isOnePriceBusiness(item)) return false
    if (groupTableFilters.priceMode === 'nonOnePrice' && isOnePriceBusiness(item)) return false
    const executionStatus = normalizeExecutionStatus(item.执行状态, item)
    if (groupTableFilters.publishStatus === 'published' && executionStatus !== '已发布') return false
    if (groupTableFilters.publishStatus === 'unpublished' && executionStatus !== '未发布') return false
    if (groupTableFilters.publishStatus === 'cancelled' && executionStatus !== '撤单') return false
    const hasLink = !!normalizePublishLink(item.链接)
    if (groupTableFilters.linkState === 'has' && !hasLink) return false
    if (groupTableFilters.linkState === 'empty' && hasLink) return false
    const revenue = Number(item.费用) || 0
    const margin = Number(item.毛利) || 0
    if (revenueMin !== null && revenue < revenueMin) return false
    if (marginMin !== null && margin < marginMin) return false
    return true
  })
})

// Sorted items by margin descending
const sortedItems = computed(() => {
  return [...groupTableFilteredItems.value].sort((a, b) => (Number(b.毛利) || 0) - (Number(a.毛利) || 0))
})

// Summary follows the selected year, with optional month narrowing.
const profitSummary = computed(() => {
  const items = excludeCancelledRecords(filteredItems.value)
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const margin = items.reduce((s, i) => s + (Number(i.毛利) || 0), 0)
  const target = currentProfitTarget()
  return { target, total, margin, rate: target > 0 ? Math.round(margin / target * 100) : 0, count: items.length, items }
})

const groupBusinessSummary = computed(() => makeBusinessSummary(filteredItems.value))

const profitProjectCount = computed(() => {
  const projects = new Set(excludeCancelledRecords(filteredItems.value).filter(isOnePriceBusiness).map(profitProjectName).filter(Boolean))
  return projects.size
})

const profitGap = computed(() => Math.max(0, profitSummary.value.target - profitSummary.value.margin))
const marginRate = computed(() => {
  if (!profitSummary.value.total) return 0
  return Math.round(profitSummary.value.margin / profitSummary.value.total * 100)
})

function uniqueSortedOptions(values) {
  return Array.from(new Set((values || []).map(value => String(value || '').trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

function normalizeSearchText(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, '')
}

function profitProductLineBucket(item) {
  const productLine = String(item?.产品线 || '').trim()
  if (productLine === '游戏') return 'game'
  if (productLine === '非游') return 'nonGame'
  const text = [item?.项目, item?.平台, item?.类型, item?.备注].filter(Boolean).join(' ')
  if (/非游|数码|电商|生态|生活|教育|汽车|美妆|母婴|食品|文旅/.test(text)) return 'nonGame'
  if (/游戏|手游|端游|页游|Steam|主机|二游|三国|逆水寒|王者|和平精英|原神|崩铁|鸣潮|LOL|DNF/i.test(text)) return 'game'
  return 'unknown'
}

function sortDataManageItems(items) {
  const rows = [...items]
  if (dataManageFilters.sortBy === 'revenue_desc') return rows.sort((a, b) => (Number(b.费用) || 0) - (Number(a.费用) || 0))
  if (dataManageFilters.sortBy === 'margin_desc') return rows.sort((a, b) => (Number(b.毛利) || 0) - (Number(a.毛利) || 0))
  if (dataManageFilters.sortBy === 'project_asc') return rows.sort((a, b) => String(a.项目 || '').localeCompare(String(b.项目 || ''), 'zh-CN'))
  if (dataManageFilters.sortBy === 'group_asc') return rows.sort((a, b) => String(a.组别 || '').localeCompare(String(b.组别 || ''), 'zh-CN'))
  return rows.sort((a, b) => (Number(b.创建时间) || 0) - (Number(a.创建时间) || 0))
}

function selectedExportFields() {
  return DATA_MANAGE_EXPORT_FIELDS.filter(field => exportFieldSelection[field.key])
}

function selectAllExportFields() {
  DATA_MANAGE_EXPORT_FIELDS.forEach(field => {
    exportFieldSelection[field.key] = true
  })
}

function resetExportFields() {
  DATA_MANAGE_EXPORT_FIELDS.forEach(field => {
    exportFieldSelection[field.key] = DEFAULT_EXPORT_FIELD_KEYS.includes(field.key)
  })
}

function clearDataManageFilters() {
  Object.assign(dataManageFilters, {
    group: '',
    account: '',
    keyword: '',
    platform: '',
    type: '',
    priceMode: '',
    productLine: '',
    publishStatus: '',
    schedule: '',
    releaseDate: '',
    linkState: '',
    source: '',
    revenueMin: '',
    revenueMax: '',
    marginMin: '',
    marginMax: '',
    sortBy: 'created_desc'
  })
}

function clearGroupTableFilters() {
  Object.assign(groupTableFilters, {
    project: '',
    account: '',
    platform: '',
    priceMode: '',
    publishStatus: '',
    linkState: '',
    revenueMin: '',
    marginMin: ''
  })
}

function exportValueForField(item, key) {
  if (key === '毛利率') {
    const revenue = Number(item.费用) || 0
    return revenue ? Math.round((Number(item.毛利) || 0) / revenue * 100) + '%' : '0%'
  }
  if (key === '执行状态') return normalizeExecutionStatus(item.执行状态, item)
  if (key === '是否发布') return normalizeExecutionStatus(item.执行状态, item) !== '未发布' ? '是' : '否'
  if (key === '内部分成') return item.内部分成 ? '是' : '否'
  return item[key] ?? ''
}

function csvCell(value) {
  const text = String(value ?? '')
  return `"${text.replace(/"/g, '""')}"`
}

function exportManagedData() {
  const fields = selectedExportFields()
  if (!fields.length) {
    showToast('请至少选择一个导出字段', 'error')
    return
  }
  const rows = dataManageFilteredItems.value
  if (!rows.length) {
    showToast('当前筛选没有可导出的数据', 'error')
    return
  }
  const csv = [
    fields.map(field => csvCell(field.label)).join(','),
    ...rows.map(item => fields.map(field => csvCell(exportValueForField(item, field.key))).join(','))
  ].join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const monthLabel = selectedMonth.value ? `${selectedMonth.value}月` : '全部月份'
  const groupLabel = dataManageFilters.group || '全量'
  link.href = url
  link.download = `流水数据_${groupLabel}_${selectedYear.value}年${monthLabel}_${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  showToast('已导出当前筛选数据', 'success')
}

function toDepartmentRow(item) {
  return {
    ...toProfitRow(item),
    组别: item.grp || ''
  }
}

function isAccountCommercialOrder(item) {
  if (!isOnePriceBusiness(item)) return false
  const account = String(item?.账号 || '').trim()
  if (!isReportableAccountName(account)) return false
  const project = String(item?.项目 || '').trim()
  const type = String(item?.类型 || '').trim()
  const text = [project, type, item?.平台, item?.备注].filter(Boolean).join(' ')
  if (!project || isGenericProjectLabel(project)) return false
  if (/流量激励|平台收益|素材|内部代做|代做分成/.test(text)) return false
  return (Number(item?.费用) || 0) > 0
}

function isReportableAccountName(account) {
  const text = String(account || '').trim()
  return !!text && !/平台收益|素材|未知/.test(text)
}

function isGenericProjectLabel(name) {
  const raw = String(name || '').trim()
  if (!raw) return true
  return ['流量激励', '平台收益', '未命名项目', '未命名'].includes(raw)
}

function normalizePlatformLabel(value) {
  const raw = String(value || '').toLowerCase()
  if (raw.includes('b站') || raw.includes('bilibili') || raw.includes('哔哩')) return 'B站'
  if (raw.includes('抖音') || raw.includes('douyin')) return '抖音'
  return ''
}

function inferVerticalLabel(item) {
  const raw = [item.项目, item.类型, item.备注].filter(Boolean).join(' ').toLowerCase()
  if (!raw) return ''
  if (/(游戏|手游|端游|电竞|steam|tap|taptap|无畏|守望|三角洲|原神|方舟|王者|传奇|幻境|西游|逆水寒|cf|和平精英|地平线|刺客信条|鸣潮|燕云|心动小镇|造梦|战火|七日世界|英魂|决斗链接|网易520|克烈)/.test(raw)) return '游戏'
  if (/(数码|科技|电子|手机|相机|耳机|路由|家电|茶吧机|冰块|飞利浦|京东|天猫|充电|笔记本|显示器|投影|平板|净水器|扫地|机器人|空气净化|按摩椅|智能眼镜|划船机|吸尘器|咖啡机|音箱|电视|ai|tcl|东芝|荣耀|三星|淘宝|美的|安吉尔|科沃斯|韦思卡尔|奥佳华|漫步者|水星家纺|雷鸟)/.test(raw)) return '数码'
  return ''
}

function normalizeMonthFilter(items) {
  return filterBySelectedPeriod(items)
}

function excludeCancelledRecords(items) {
  return (items || []).filter(item => !isExecutionCancelled(item.执行状态, item))
}

function makeGroupMap() {
  const map = new Map(GROUPS.map(group => [group.label, {
    group: group.label,
    revenue: 0,
    margin: 0,
    count: 0,
    commercialOrderCount: 0,
    projects: new Set(),
    accounts: new Set()
  }]))
  return map
}

function cap(value) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

const departmentSummary = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const margin = items.reduce((s, i) => s + (Number(i.毛利) || 0), 0)
  const projects = new Set()
  const fallbackProjects = new Set()
  const accounts = new Set()
  const groups = new Set()
  let commercialOrderCount = 0
  for (const item of items) {
    if (item.项目) {
      fallbackProjects.add(item.项目)
      if (isOnePriceBusiness(item) && !isGenericProjectLabel(item.项目)) projects.add(profitProjectName(item))
    }
    if (item.账号) accounts.add(item.账号)
    if (item.组别) groups.add(item.组别)
    if (isAccountCommercialOrder(item)) commercialOrderCount += 1
  }
  const projectCount = projects.size || fallbackProjects.size
  return {
    total,
    margin,
    count: items.length,
    commercialOrderCount,
    projectCount,
    accountCount: accounts.size,
    groupCount: groups.size,
    marginRate: total ? Math.round(margin / total * 100) : 0
  }
})

const departmentTargetSummary = computed(() => {
  const targets = currentDepartmentTargets()
  const revenueTarget = revenueTargetValue(targets)
  const marginTarget = marginTargetValue(targets)
  const revenue = Number(departmentSummary.value.total) || 0
  const margin = Number(departmentSummary.value.margin) || 0
  return {
    revenueTarget,
    marginTarget,
    revenueRate: revenueTarget ? Math.round(revenue / revenueTarget * 100) : 0,
    marginRate: marginTarget ? Math.round(margin / marginTarget * 100) : 0,
    revenueGap: Math.max(0, revenueTarget - revenue),
    marginGap: Math.max(0, marginTarget - margin)
  }
})

const groupPerformance = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const map = makeGroupMap()
  for (const item of items) {
    const label = item.组别 || normalizeProfitGroup(item.组别) || inferGroupFromAccount(item.账号) || ''
    const target = map.get(label)
    if (!target) continue
    target.revenue += Number(item.费用) || 0
    target.margin += Number(item.毛利) || 0
    target.count += 1
    if (isAccountCommercialOrder(item)) target.commercialOrderCount += 1
    if (isOnePriceBusiness(item) && item.项目) target.projects.add(profitProjectName(item))
    if (item.账号) target.accounts.add(item.账号)
  }
  const rows = [...map.values()].map(item => ({
    ...item,
    projects: item.projects.size,
    accounts: item.accounts.size,
    marginRate: item.revenue ? Math.round(item.margin / item.revenue * 100) : 0
  }))
  const maxRevenue = Math.max(1, ...rows.map(item => item.revenue))
  return rows
    .map(item => ({ ...item, pct: Math.round(item.revenue / maxRevenue * 100) }))
    .sort((a, b) => b.revenue - a.revenue)
})

const platformPerformance = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const map = new Map()
  for (const item of items) {
    const key = item.平台 || '未知'
    const curr = map.get(key) || { name: key, revenue: 0, margin: 0 }
    curr.revenue += Number(item.费用) || 0
    curr.margin += Number(item.毛利) || 0
    map.set(key, curr)
  }
  return [...map.values()]
    .map(item => ({ ...item, share: total ? Math.round(item.revenue / total * 100) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)
})

const categoryPerformance = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const map = new Map()
  for (const item of items) {
    const key = item.类型 || '未分类'
    const curr = map.get(key) || { name: key, revenue: 0, margin: 0 }
    curr.revenue += Number(item.费用) || 0
    curr.margin += Number(item.毛利) || 0
    map.set(key, curr)
  }
  return [...map.values()]
    .map(item => ({ ...item, share: total ? Math.round(item.revenue / total * 100) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)
})

const platformVerticalBoard = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const buckets = [
    { name: '抖音游戏', revenue: 0, margin: 0, count: 0 },
    { name: 'B站游戏', revenue: 0, margin: 0, count: 0 },
    { name: '非游数码', revenue: 0, margin: 0, count: 0 },
    { name: '非一口价', revenue: 0, margin: 0, count: 0 }
  ]
  for (const item of items) {
    const bucketName = getProfitBusinessBucket(item)
    const bucket = buckets.find(entry => entry.name === bucketName)
    if (!bucket) continue
    bucket.revenue += Number(item.费用) || 0
    bucket.margin += Number(item.毛利) || 0
    bucket.count += 1
  }
  return buckets.map(bucket => ({
    ...bucket,
    share: total ? Math.round(bucket.revenue / total * 100) : 0,
    marginRate: bucket.revenue ? Math.round(bucket.margin / bucket.revenue * 100) : 0
  }))
})

const platformVerticalCoverage = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const moduleNames = new Set(platformVerticalBoard.value.map(item => item.name))
  let matchedRevenue = 0
  let matchedCount = 0
  for (const item of items) {
    if (moduleNames.has(getProfitBusinessBucket(item))) {
      matchedRevenue += Number(item.费用) || 0
      matchedCount += 1
    }
  }
  return {
    matchedRevenue,
    matchedCount,
    unmatchedRevenue: Math.max(0, total - matchedRevenue),
    unmatchedCount: Math.max(0, items.length - matchedCount)
  }
})

const platformVerticalUnmatched = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const moduleNames = new Set(platformVerticalBoard.value.map(item => item.name))
  const map = new Map()
  for (const item of items) {
    const name = getProfitBusinessBucket(item)
    if (moduleNames.has(name)) continue
    const curr = map.get(name) || { name, revenue: 0, count: 0 }
    curr.revenue += Number(item.费用) || 0
    curr.count += 1
    map.set(name, curr)
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 4)
})

const projectRanking = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const candidates = items.filter(item => !isGenericProjectLabel(item.项目))
  const sourceItems = candidates.length ? candidates : items
  const map = new Map()
  for (const item of sourceItems) {
    const key = item.项目 || '未命名项目'
    const curr = map.get(key) || { name: key, revenue: 0, margin: 0, count: 0 }
    curr.revenue += Number(item.费用) || 0
    curr.margin += Number(item.毛利) || 0
    curr.count += 1
    map.set(key, curr)
  }
  const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue)
  const maxRevenue = Math.max(1, ...rows.map(item => item.revenue))
  return rows.slice(0, 8).map(item => ({ ...item, pct: Math.round(item.revenue / maxRevenue * 100) }))
})

const accountRanking = computed(() => {
  const items = excludeCancelledRecords(normalizeMonthFilter(departmentEffectiveItems.value))
  const map = new Map()
  for (const item of items) {
    const key = item.账号 || '未知账号'
    if (!isReportableAccountName(key)) continue
    const curr = map.get(key) || { name: key, group: item.组别 || '', revenue: 0, margin: 0, count: 0, commercialCount: 0 }
    curr.group = curr.group || item.组别 || ''
    curr.revenue += Number(item.费用) || 0
    curr.margin += Number(item.毛利) || 0
    curr.count += 1
    if (isAccountCommercialOrder(item)) curr.commercialCount += 1
    map.set(key, curr)
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10)
})

function shortPodiumName(name) {
  const text = String(name || '').trim()
  return text.length > 6 ? text.slice(0, 6) + '...' : text
}

const accountPodiumRows = computed(() => {
  const rows = accountRanking.value
  const maxRevenue = Math.max(1, ...rows.map(item => Math.max(0, Number(item.revenue) || 0)))
  return rows.map((item, index) => ({
    ...item,
    rank: index + 1,
    shortName: shortPodiumName(item.name),
    width: Math.max(6, Math.round(Math.max(0, Number(item.revenue) || 0) / maxRevenue * 100))
  }))
})

const deptPalette = ['#22c55e', '#f59e0b', '#06b6d4', '#ef4444', '#8b5cf6', '#14b8a6']

const departmentRadar = computed(() => {
  const revenueByGroup = new Map(groupPerformance.value.map(item => [item.group, Number(item.revenue) || 0]))
  const maxRevenue = Math.max(1, ...groupPerformance.value.map(item => Number(item.revenue) || 0))
  const axes = GROUPS.map(group => {
    const revenue = revenueByGroup.get(group.label) || 0
    return {
      label: group.label.replace('内容', ''),
      fullLabel: group.label,
      score: cap(revenue / maxRevenue * 100),
      revenue
    }
  })
  const centerX = 130
  const centerY = 120
  const radius = 100
  return axes.map((axis, index) => {
    const angle = (-90 + index * 60) * Math.PI / 180
    const outer = {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius
    }
    const score = axis.score
    const point = {
      x: centerX + Math.cos(angle) * radius * (score / 100),
      y: centerY + Math.sin(angle) * radius * (score / 100)
    }
    const labelPoint = {
      x: centerX + Math.cos(angle) * 110,
      y: centerY + Math.sin(angle) * 110
    }
    return { ...axis, outer, point, labelPoint }
  })
})

const departmentRadarPoints = computed(() => {
  return departmentRadar.value.map(axis => `${axis.point.x},${axis.point.y}`).join(' ')
})

// Previous month comparison
const prevMonthData = computed(() => {
  if (!selectedMonth.value) return null
  const month = Number(selectedMonth.value) || 0
  const year = Number(selectedYear.value) || currentYear
  const accountKeys = currentComparisonAccountKeys(month, year)
  const prev = previousPeriod(month, year)
  const previous = summarizeAccountAlignedPeriod(prev.month, prev.year, accountKeys)
  return previous.count ? previous : null
})

const prevMonthDiff = computed(() => {
  if (!prevMonthData.value) return 0
  const month = Number(selectedMonth.value) || 0
  const year = Number(selectedYear.value) || currentYear
  const accountKeys = currentComparisonAccountKeys(month, year)
  const current = summarizeAccountAlignedPeriod(month, year, accountKeys)
  const currTotal = comparisonValue(current)
  const prevTotal = comparisonValue(prevMonthData.value)
  if (prevTotal === 0) return currTotal > 0 ? 100 : 0
  return Math.round((currTotal - prevTotal) / prevTotal * 100)
})

function summarizeProfitItems(items) {
  const rows = items || []
  const total = rows.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const margin = rows.reduce((s, i) => s + (Number(i.毛利) || 0), 0)
  const onePriceProjects = new Set(rows.filter(isOnePriceBusiness).map(profitProjectName).filter(Boolean))
  return { total, margin, count: rows.length, projects: onePriceProjects.size }
}

function compareRate(current, base) {
  if (!base) return current ? 100 : 0
  return Math.round((current - base) / base * 100)
}

function compareClass(rate) {
  if (rate == null) return 'flat'
  if (rate > 0) return 'up'
  if (rate < 0) return 'down'
  return 'flat'
}

function comparisonValue(summary) {
  return isDepartmentView.value ? Number(summary?.total) || 0 : Number(summary?.margin) || 0
}

function comparisonMetricLabel() {
  return isDepartmentView.value ? '流水' : '毛利'
}

function previousPeriod(month, year) {
  let prevMonth = month ? month - 1 : 0
  let prevYear = year
  if (month && prevMonth <= 0) {
    prevMonth = 12
    prevYear = year - 1
  }
  return { month: prevMonth, year: prevYear }
}

function comparisonSourceItems() {
  if (isDepartmentView.value) {
    return departmentEffectiveItems.value.length ? departmentEffectiveItems.value : departmentItems.value
  }
  return departmentItems.value.length ? departmentItems.value : currentItems.value
}

function addAccountKey(target, account) {
  if (!isReportableAccountName(account)) return
  const key = normalizeAccountKey(account)
  if (key) target.add(key)
}

function currentComparisonAccountKeys(month, year) {
  const keys = new Set()
  const baseAccounts = isDepartmentView.value ? allProfitAccounts() : currentGroupAccounts()
  baseAccounts.forEach(account => addAccountKey(keys, account))
  const currentRows = isDepartmentView.value
    ? filterBySelectedPeriod(comparisonSourceItems(), month, year)
    : filterBySelectedPeriod(currentItems.value, month, year)
  currentRows.forEach(item => addAccountKey(keys, item.账号))
  return keys
}

function summarizeAccountAlignedPeriod(month, year, accountKeys) {
  const rows = filterBySelectedPeriod(comparisonSourceItems(), month, year)
    .filter(item => accountKeys.has(normalizeAccountKey(item.账号)))
  return summarizeProfitItems(rows)
}

function accountPeriodSummary(account, month, year) {
  const key = normalizeAccountKey(account)
  if (!key) return { total: 0, margin: 0, count: 0, projects: 0 }
  return summarizeAccountAlignedPeriod(month, year, new Set([key]))
}

const historyComparison = computed(() => {
  const month = Number(selectedMonth.value) || 0
  const year = Number(selectedYear.value) || currentYear
  const accountKeys = currentComparisonAccountKeys(month, year)
  const current = summarizeAccountAlignedPeriod(month, year, accountKeys)
  const prev = previousPeriod(month, year)
  const previous = month ? summarizeAccountAlignedPeriod(prev.month, prev.year, accountKeys) : null
  const lastYear = month ? summarizeAccountAlignedPeriod(month, year - 1, accountKeys) : null
  return {
    current,
    previous,
    lastYear,
    accountCount: accountKeys.size,
    cards: [
      {
        key: 'mom',
        label: '环比上月',
        value: previous && previous.count ? `${compareRate(comparisonValue(current), comparisonValue(previous))}%` : '待补数据',
        note: previous && previous.count ? `账号对齐 ${accountKeys.size} 个；上月${comparisonMetricLabel()} ￥${comparisonValue(previous).toLocaleString()}` : '导入上月数据后自动计算'
      },
      {
        key: 'yoy',
        label: '同比去年',
        value: lastYear && lastYear.count ? `${compareRate(comparisonValue(current), comparisonValue(lastYear))}%` : '待补数据',
        note: lastYear && lastYear.count ? `账号对齐 ${accountKeys.size} 个；去年同月${comparisonMetricLabel()} ￥${comparisonValue(lastYear).toLocaleString()}` : '等待补充去年同期数据'
      },
      {
        key: 'projects',
        label: '一口价项目数对比',
        value: previous && previous.count ? `${current.projects - previous.projects >= 0 ? '+' : ''}${current.projects - previous.projects}` : `${current.projects}`,
        note: `当前 ${current.projects} 个一口价项目 / ${current.count} 条记录`
      }
    ]
  }
})
const circumference = 52 * 2 * Math.PI // r=52, 2πr
const donutPerimeter = 2 * Math.PI * 70 // r=70

const bizColors = ['#7b2fff', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899']
function normalizeProfitBusinessPlatform(platform) {
  const text = String(platform || '').trim()
  if (/B站|哔哩|bilibili/i.test(text)) return 'B站'
  if (/抖音|douyin/i.test(text)) return '抖音'
  if (/快手|kuaishou/i.test(text)) return '快手'
  return text
}

function getProfitBusinessBucket(item) {
  const businessType = String(item.类型 || '').trim()
  const rawPlatform = String(item.平台 || '').trim()
  const platform = normalizeProfitBusinessPlatform(rawPlatform)
  const productLine = String(item.产品线 || '').trim()

  if (businessType && businessType !== '一口价') return '非一口价'
  if (productLine === '非游' || /数码/.test(rawPlatform)) return '非游数码'
  if (!productLine) return '未标产品线'
  if (productLine === '游戏' && platform === 'B站') return 'B站游戏'
  if (productLine === '游戏' && (platform === '抖音' || platform === '快手')) return '抖音游戏'
  if (platform) return `${platform}${productLine}`.trim()
  return '未标产品线'
}

const bizBreakdown = computed(() => {
  const items = excludeCancelledRecords(filteredItems.value)
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  if (total === 0) return []

  const map = {}
  for (const item of items) {
    const type = getProfitBusinessBucket(item)
    const row = map[type] || { amount: 0, count: 0 }
    row.amount += Number(item.费用) || 0
    row.count += 1
    map[type] = row
  }

  return Object.entries(map)
    .map(([type, row]) => ({
      type,
      amount: row.amount,
      count: row.count,
      pct: Math.round(row.amount / total * 100)
    }))
    .sort((a, b) => b.amount - a.amount)
})

// 环形图扇区计算 (r=70)
const donutSegments = computed(() => {
  const rows = bizBreakdown.value
  const total = rows.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  if (total === 0) return []

  let offset = donutPerimeter * 0.25 // 从顶部开始(3点钟方向)

  return rows
    .map(({ type, amount }) => {
      const pct = amount / total
      const dashLen = donutPerimeter * pct
      const seg = { type, amount, pct: Math.round(pct * 100), dash: dashLen, offset }
      offset -= dashLen
      return seg
    })
})

// 每个账号的流水
const accountBreakdown = computed(() => {
  const items = excludeCancelledRecords(filteredItems.value)
  const map = new Map()
  for (const item of items) {
    const acc = item.账号 || '未知'
    if (!isReportableAccountName(acc)) continue
    const row = map.get(acc) || { account: acc, amount: 0, margin: 0, count: 0, commercialCount: 0 }
    row.amount += Number(item.费用) || 0
    row.margin += Number(item.毛利) || 0
    row.count += 1
    if (isAccountCommercialOrder(item)) row.commercialCount += 1
    map.set(acc, row)
  }
  const rows = [...map.values()]
  const max = Math.max(1, ...rows.map(item => item.amount))
  const month = Number(selectedMonth.value) || 0
  const year = Number(selectedYear.value) || currentYear
  const prev = previousPeriod(month, year)
  return rows
    .map(item => {
      const previous = month ? accountPeriodSummary(item.account, prev.month, prev.year) : null
      const lastYear = month ? accountPeriodSummary(item.account, month, year - 1) : null
      const momRate = previous && previous.count ? compareRate(item.margin, previous.margin) : null
      const yoyRate = lastYear && lastYear.count ? compareRate(item.margin, lastYear.margin) : null
      return {
        ...item,
        pct: Math.round(item.amount / max * 100),
        momRate,
        yoyRate,
        momLabel: previous && previous.count ? `${momRate >= 0 ? '+' : ''}${momRate}%` : '待补',
        yoyLabel: lastYear && lastYear.count ? `${yoyRate >= 0 ? '+' : ''}${yoyRate}%` : '待补'
      }
    })
    .sort((a, b) => b.amount - a.amount)
})

const accountOrderSummary = computed(() => ({
  totalOrders: accountBreakdown.value.reduce((sum, item) => sum + item.commercialCount, 0),
  accountCount: accountBreakdown.value.filter(item => item.commercialCount > 0).length
}))

function profitRowBelongsToGroup(item, groupLabel) {
  const label = item.组别 || inferGroupFromAccount(item.账号) || ''
  if (groupLabel === '内容一部') return label === '内容一部' || label === '内容六组'
  return label === groupLabel
}

function seedGroupDataFromDepartment(items) {
  const byGroup = new Map(GROUPS.map(group => [group.label, []]))
  for (const item of items || []) {
    GROUPS.forEach(group => {
      if (profitRowBelongsToGroup(item, group.label)) {
        byGroup.get(group.label).push(item)
      }
    })
  }
  GROUPS.forEach(group => {
    groupData[group.id] = byGroup.get(group.label) || []
    profitLoadedGroups[group.id] = true
  })
}

async function loadProfitData(options = {}) {
  const hasCached = profitLoadedGroups[activeGroup.value] || (groupData[activeGroup.value] || []).length > 0
  const showBlocking = !options.silent && !hasCached
  if (showBlocking) loadingProfit.value = true
  try {
    const grpLabel = GROUPS.find(g => g.id === activeGroup.value)?.label || '???'
    const years = Array.from(new Set([Number(selectedYear.value) || currentYear, (Number(selectedYear.value) || currentYear) - 1]))
    const responses = await Promise.all(years.map(year => listProfits(grpLabel, { year })))
    const items = responses.flatMap(d => (d.data || []).map(toProfitRow))
    groupData[activeGroup.value] = items
    profitLoadedGroups[activeGroup.value] = true
  } catch(e) {
    showToast('????: ' + e.message, 'error')
  } finally {
    if (showBlocking) loadingProfit.value = false
  }
}

async function loadDepartmentData(options = {}) {
  const showBlocking = !options.silent && !departmentLoaded.value
  loadingDepartment.value = true
  try {
    const years = Array.from(new Set([Number(selectedYear.value) || currentYear, (Number(selectedYear.value) || currentYear) - 1]))
    const responses = await Promise.all(years.map(year => listProfits(null, { year })))
    const items = responses.flatMap(d => (d.data || []).map(toDepartmentRow))
    departmentItems.value = items
    departmentLoaded.value = true
    seedGroupDataFromDepartment(items)
  } catch (e) {
    showToast('????????: ' + e.message, 'error')
  } finally {
    loadingDepartment.value = false
  }
}

// ---- entry ----
const profitText = ref('')
const profitParsing = ref(false)
const profitWriting = ref(false)
const feishuPulling = ref(false)
const profitDragOver = ref(false)
const profitFileName = ref('')
const parsedRecords = ref([])
const parsedError = ref('')
const entryExpanded = ref(false)

const profitParseMode = ref('')

function defaultProfitSchedule() {
  const year = Number(selectedYear.value) || currentYear
  const month = Number(selectedMonth.value) || new Date().getMonth() + 1
  return `${year}年${month}月`
}

function normalizeProfitSchedule(value) {
  const raw = String(value || '').trim()
  const fallbackYear = Number(selectedYear.value) || currentYear
  const yearMonthMatch = raw.match(/\b(20\d{2})\s*[-/.年]\s*(1[0-2]|0?[1-9])(?:\s*月|[-/.])/)
  if (yearMonthMatch) return `${Number(yearMonthMatch[1])}年${Number(yearMonthMatch[2])}月`
  const shortYearMatch = raw.match(/(^|[^\d])(\d{2})\s*\.\s*(1[0-2]|0?[1-9])\s*月?/)
  if (shortYearMatch) return `${2000 + Number(shortYearMatch[2])}年${Number(shortYearMatch[3])}月`
  const cnMatch = raw.match(/(^|[^\d])(1[0-2]|0?[1-9])\s*月/)
  if (cnMatch) return `${fallbackYear}年${Number(cnMatch[2])}月`
  const shortDateMatch = raw.match(/(^|[^\d])(1[0-2]|0?[1-9])\s*[/.]\s*\d{1,2}/)
  if (shortDateMatch) return `${fallbackYear}年${Number(shortDateMatch[2])}月`
  return defaultProfitSchedule()
}

function getScheduleMonthNumber(value) {
  const match = String(value || '').match(/(^|[^\d])(1[0-2]|0?[1-9])\s*月/)
  return match ? Number(match[2]) : 0
}

function extractProfitAmount(text) {
  const raw = String(text || '').replace(/,/g, '')
  const yuan = [...raw.matchAll(/(?:¥|￥)?\s*(\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB|合计)/g)]
  if (yuan.length) return Number(yuan[yuan.length - 1][1]) || 0
  const nums = [...raw.matchAll(/\d+(?:\.\d+)?/g)]
    .map(m => Number(m[0]))
    .filter(n => Number.isFinite(n))
  return nums.length ? Math.max(...nums) : 0
}

function currentGroupAccounts() {
  return GROUPS.find(g => g.id === activeGroup.value)?.accounts || []
}

function allProfitAccounts() {
  return Array.from(new Set(GROUPS.flatMap(group => group.accounts || []))).filter(Boolean)
}

function profitAccountScope() {
  return (isDataManageView.value || profitImportMode.value === 'total') ? allProfitAccounts() : currentGroupAccounts()
}

function normalizeAccountKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s·丶_\-—]+/g, '')
}

function inferGroupFromAccount(account) {
  const key = normalizeAccountKey(account)
  if (!key) return ''
  const match = GROUPS.find(group => (group.accounts || []).some(item => normalizeAccountKey(item) === key))
  return match?.label || ''
}

function preserveSpecialProfitProject(text) {
  return /平台收益|代做|素材代做/.test(String(text || ''))
}

function extractProjectFromProfitText(text) {
  const raw = String(text || '')
  const match = raw.match(/(?:合作产品|投放产品|推广产品|标的|产品|项目|游戏)\s*[：:]\s*([^\n\r]+)/)
  return match ? match[1].trim() : ''
}

function extractPlatformFromProfitText(text) {
  const raw = String(text || '')
  const match = raw.match(/(?:合作平台|平台)\s*[：:]\s*([^\n\r]+)/)
  return match ? normalizeProfitPlatform({ platform: match[1].trim() }) : ''
}

function extractScheduleFromProfitText(text) {
  const raw = String(text || '')
  const match = raw.match(/(?:推广档期|档期|发布时间)\s*[：:]\s*([^\n\r]+)/)
  return match ? normalizeProfitSchedule(match[1]) : ''
}

function extractLockDateFromProfitText(text) {
  const raw = String(text || '')
  const match = raw.match(/(?:发布时间|推广档期|档期)\s*[：:]\s*(?:(20\d{2})\s*年\s*)?(1[0-2]|0?[1-9])\s*月\s*(\d{1,2})\s*日?/)
  if (!match) return ''
  const year = Number(match[1]) || Number(selectedYear.value) || currentYear
  const month = String(Number(match[2])).padStart(2, '0')
  const day = String(Number(match[3])).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function extractFeeSection(text) {
  const raw = String(text || '')
  const match = raw.match(/(?:^|\n)\s*(?:二[、.．]|2[、.．])?\s*费用\s*[：:]?\s*\n?([\s\S]*?)(?=\n\s*(?:三[、.．]|3[、.．])?\s*(?:备注|补充|其他)|$)/)
  return match ? match[1].trim() : raw
}

function parseFeeSectionProfitText(text) {
  const project = extractProjectFromProfitText(text) || '未命名项目'
  const platform = extractPlatformFromProfitText(text) || '抖音'
  const schedule = extractScheduleFromProfitText(text) || defaultProfitSchedule()
  const lockDate = extractLockDateFromProfitText(text)
  const accounts = profitAccountScope()
  const feeSection = extractFeeSection(text)
  const records = []

  for (const account of accounts) {
    if (!account || account === '素材') continue
    const escaped = account.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const lineMatch = feeSection.match(new RegExp('([^\\n\\r]*' + escaped + '[^\\n\\r]*)', 'i'))
    const line = lineMatch ? lineMatch[1] : ''
    if (!line) continue
    const fee = extractActualCooperationAmount(line)
    if (fee <= 0) continue
    const orderAmount = extractQuotedAmount(line)
    const group = inferGroupFromAccount(account)
    records.push({
      grp: group,
      account,
      project,
      platform,
      fee,
      margin: calcMargin(fee, platform),
      schedule,
      note: [line.trim(), lockDate ? `发布时间：${lockDate}` : ''].filter(Boolean).join('；'),
      order_amount: orderAmount,
      final_amount: fee,
      lock_date: lockDate,
      entry_source: 'ai'
    })
  }
  return records
}

function extractActualCooperationAmount(line) {
  const raw = String(line || '').replace(/,/g, '')
  const explicit = raw.match(/(?:实际合作金额|实际金额|合作金额|最终合作价|最终合作价格)[：:\s]*[^=\n\r]*=\s*(\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB)?/i)
  if (explicit) return Math.round(Number(explicit[1]) || 0)
  const named = raw.match(/(?:实际合作金额|实际金额|合作金额|最终合作价|最终合作价格)[：:\s]*(\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB)?/i)
  if (named) return Math.round(Number(named[1]) || 0)
  const yuan = [...raw.matchAll(/(\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB)/gi)]
  if (yuan.length) return Math.round(Number(yuan[yuan.length - 1][1]) || 0)
  return extractProfitAmount(raw)
}

function extractQuotedAmount(line) {
  const raw = String(line || '').replace(/,/g, '')
  const match = raw.match(/(?:报价|刊例价|下单金额)[：:\s]*(\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB)?/i)
  return match ? Math.round(Number(match[1]) || 0) : 0
}

function extractProfitCount(text) {
  const match = String(text || '').match(/(\d+)\s*(?:条|篇|个|支|单)/)
  return match ? match[1] : ''
}

function normalizeProfitPlatform(record, sourceText = '') {
  const raw = [record.platform, record.type, record.category, record.note, sourceText].filter(Boolean).join(' ')
  if (/抖音|douyin/i.test(raw)) return '抖音'
  if (/B站|b站|哔哩|bilibili/i.test(raw)) return 'B站'
  if (/快手/.test(raw)) return '快手'
  if (/星广|星图/.test(raw)) return '星广'
  if (/代做|素材代做|素材/.test(raw)) return '代做'
  if (/小红书/.test(raw)) return '小红书'
  if (/视频号/.test(raw)) return '视频号'
  return record.platform || '抖音'
}

function normalizeProfitAccount(account, sourceText = '', options = {}) {
  const text = String(sourceText || '')
  const raw = String(account || '').trim()
  if (options.preserveAccount && raw && !/^未知|未填写|无$/.test(raw)) return raw
  const accounts = profitAccountScope()
  const hit = accounts.find(a => text.includes(a))
  if (hit) return hit
  if (/平台收益/.test(text)) return '平台收益'
  if (/素材|代做/.test(text)) return accounts.includes('素材') ? '素材' : '素材'
  if (!raw || /^未知|未填写|无$/.test(raw)) return ''
  return raw
}

function normalizeProfitProject(project, sourceText = '', options = {}) {
  let raw = String(project || '').trim()
  const source = String(sourceText || '').trim()
  if (/(维护标准|总表|汇总|提报|模板|明细|清单|报表|台账|数据表)/.test(raw)) raw = ''
  if (!raw || raw.length > 24 || /元|合计|条/.test(raw)) raw = source
  for (const acc of profitAccountScope()) raw = raw.replaceAll(acc, ' ')
  raw = raw
    .replace(/(?:¥|￥)?\s*\d+(?:\.\d+)?\s*(?:元|块|rmb|RMB|合计)?/gi, ' ')
    .replace(/\d+\s*(?:条|篇|个|支|单)/g, ' ')
  const shouldPreservePlatformProject = /平台收益/.test(source) || /平台收益/.test(raw)
  if (shouldPreservePlatformProject) raw = raw.replace(/合计|确认|报价|费用|流水/g, ' ')
  else raw = raw.replace(/素材代做|代做|素材|合计|确认|报价|费用|流水/g, ' ')
  raw = raw
    .replace(/[，,。；;：:\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  raw = dedupeProjectWords(raw)
  return raw || String(project || '').trim() || (options.allowBlankProject ? '' : '未命名项目')
}

function dedupeProjectWords(value) {
  const parts = String(value || '').split(/\s+/).filter(Boolean)
  const cleaned = []
  for (const part of parts) {
    if (cleaned.includes(part)) continue
    if (cleaned.some(prev => prev.includes(part))) continue
    cleaned.push(part)
  }
  return cleaned.join(' ').trim()
}

function normalizeProfitGroup(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const aliases = {
    '内容一组': '内容一部',
    '内用二组': '内容二组',
    '内容2组': '内容二组',
    '内容4组': '内容四组'
  }
  if (aliases[raw]) return aliases[raw]
  const exact = GROUPS.find(g => g.label === raw)
  if (exact) return exact.label
  const compact = raw.replace(/\s+/g, '')
  const fuzzy = GROUPS.find(g => compact.includes(g.label.replace(/\s+/g, '')))
  return fuzzy?.label || ''
}

function inferBusinessType(record = {}, sourceText = '') {
  const raw = [
    record.business_type,
    record.businessType,
    record.category,
    record.type,
    record.platform,
    record.project,
    record.note,
    sourceText
  ].filter(Boolean).join(' ')
  if (/星广联投.*非保底|非保底.*星广联投/.test(raw)) return '星广联投非保底'
  if (/星广联投|保底/.test(raw)) return '星广联投-保底'
  if (/内部代做|原组|代做组|分成/.test(raw)) return '内部代做'
  if (/素材/.test(raw)) return '素材'
  if (/内容电商|电商|带货/.test(raw)) return '内容电商'
  if (/生态/.test(raw)) return '生态'
  if (/流量激励|激励/.test(raw)) return '流量激励'
  if (/其他/.test(raw)) return '其他'
  return record.category || record.type || '一口价'
}

function normalizeProfitRecord(record, sourceText = '', options = {}) {
  const source = sourceText || record.raw || record.note || ''
  const enrichedSource = [source, record.category, record.project, record.platform].filter(Boolean).join(' ')
  const fee = Number(String(record.fee ?? record.revenue ?? record.amount ?? '').replace(/,/g, '')) || extractProfitAmount(source)
  const parsedMargin = Number(String(record.margin ?? record.profit ?? '').replace(/,/g, '')) || 0
  const platform = normalizeProfitPlatform(record, source)
  const orderAmount = Number(String(record.order_amount ?? record.orderAmount ?? '').replace(/,/g, '')) || 0
  const finalAmount = Number(String(record.final_amount ?? record.finalAmount ?? '').replace(/,/g, '')) || fee
  const projectedMargin = Number(String(record.projected_margin ?? record.projectedMargin ?? '').replace(/,/g, '')) || parsedMargin || calcMargin(fee, platform)
  const publishDate = record.publish_date || record.publishDate || ''
  const link = normalizePublishLink(record.link || record.url || '')
  const executionStatus = normalizeExecutionStatus(
    record.execution_status || record.executionStatus || record.status || record.publish_status || record.publishStatus,
    { 是否发布: record.is_published || record.isPublished || record.published, 发布日期: publishDate, 链接: record.link || record.url || '' }
  )
  const businessType = inferBusinessType(record, source)
  const schedule = normalizeProfitSchedule(record.schedule || record.month)
  const account = normalizeProfitAccount(record.account, enrichedSource, { preserveAccount: options.preserveAccount })
  const project = normalizeProfitProject(record.project, enrichedSource, options)
  const count = record.count || extractProfitCount(source)
  const noteParts = []
  if (record.note) noteParts.push(String(record.note))
  if (source && !noteParts.includes(source)) noteParts.push(source)
  if (count && !noteParts.some(n => n.includes(count + '条'))) noteParts.push('数量：' + count + '条')
  if (/素材代做|代做/.test(source) && !noteParts.some(n => n.includes('素材代做'))) noteParts.push('类型：素材代做')
  return {
    ...record,
    account,
    project,
    platform,
    category: businessType,
    business_type: businessType,
    fee,
    margin: parsedMargin || calcMargin(fee, platform),
    schedule,
    note: noteParts.filter(Boolean).join('；'),
    entry_source: record.entry_source || record.entrySource || (options.entrySource || 'ai'),
    origin_group: normalizeProfitGroup(record.origin_group || record.originGroup || ''),
    producer_group: normalizeProfitGroup(record.producer_group || record.producerGroup || ''),
    origin_share: Number(record.origin_share ?? record.originShare ?? 30) || 30,
    producer_share: Number(record.producer_share ?? record.producerShare ?? 70) || 70,
    split_enabled: record.split_enabled || record.splitEnabled || businessType === '内部代做' ? 1 : 0,
    order_amount: orderAmount,
    final_amount: finalAmount,
    projected_margin: projectedMargin,
    lock_date: record.lock_date || record.lockDate || '',
    publish_date: publishDate,
    execution_status: executionStatus,
    is_published: executionStatus !== '未发布' ? 1 : 0,
    original_id: record.original_id || record.originalId || '',
    product_line: record.product_line || record.productLine || '',
    link,
    order_no: record.order_no || record.orderNo || '',
    crm_order_no: record.crm_order_no || record.crmOrderNo || ''
  }
}

function prepareTotalImportRecords(records, sourceText = '') {
  return (records || [])
    .map((record, index) => {
      const source = record.raw || record.source || record.note || sourceText || ''
      const normalized = normalizeProfitRecord({
        ...record,
        schedule: record.schedule || record.month,
        month: record.month || record.schedule
      }, source, { preserveSpecialProject: true, preserveAccount: true, allowBlankProject: true })
      const explicitGroup = normalizeProfitGroup(record.grp || record.group || normalized.grp)
      const inferredGroup = explicitGroup || inferGroupFromAccount(normalized.account)
      return {
        ...normalized,
        grp: inferredGroup,
        __sourceIndex: index
      }
    })
    .filter(r => Number(r.fee) > 0)
    .filter(r => r.grp)
}

function splitProfitInput(text) {
  return String(text || '')
    .split(/\n+|；|;/)
    .map(t => t.trim())
    .filter(Boolean)
}

function localRuleParseProfitText(text) {
  const confirmationRecords = parseProfitConfirmationText(text, {
    groups: GROUPS,
    selectedYear: selectedYear.value,
    selectedMonth: selectedMonth.value
  })
  if (confirmationRecords.length) return confirmationRecords
  const feeSectionRecords = parseFeeSectionProfitText(text).map(record => ({ ...record, entry_source: 'rule' }))
  if (feeSectionRecords.length) return feeSectionRecords
  const accounts = profitAccountScope()
  return splitProfitInput(text)
    .map(chunk => normalizeProfitRecord({ raw: chunk }, chunk))
    .filter(r => r.fee > 0 && accounts.includes(r.account))
}

function applyParsedProfitRecords(records, mode, sourceText = profitText.value) {
  const accounts = profitAccountScope()
  const sourceProject = extractProjectFromProfitText(sourceText)
  const sourceSchedule = extractScheduleFromProfitText(sourceText)
  const lockDate = extractLockDateFromProfitText(sourceText)
  const normalized = (records || [])
    .map(r => normalizeProfitRecord({
      ...r,
      project: sourceProject && (!r.project || r.project === '未命名项目') ? sourceProject : r.project,
      schedule: sourceSchedule || r.schedule || r.month,
      lock_date: r.lock_date || r.lockDate || lockDate
    }, r.raw || r.source || r.note || sourceText))
    .filter(r => Number(r.fee) > 0)
    .filter(r => accounts.includes(r.account))
    .map(r => ({
      ...r,
      grp: normalizeProfitGroup(r.grp || r.group) || inferGroupFromAccount(r.account)
    }))
  parsedRecords.value = normalized
  if (normalized.length) {
    showToast((mode === 'smart' ? '智能解析' : '规则解析') + '出 ' + normalized.length + ' 条记录，确认后写入', 'success')
    return true
  }
  return false
}

async function parseProfitTextRule() {
  if (!profitText.value.trim()) { showToast('请粘贴确认信息', 'error'); return }
  profitParsing.value = true
  profitParseMode.value = 'rule'
  parsedError.value = ''
  parsedRecords.value = []
  try {
    const localRecords = localRuleParseProfitText(profitText.value)
    const d = await parseProfitInput(profitText.value).catch(() => ({ records: [] }))
    const records = localRecords.length ? localRecords : (d.records || [])
    if (!applyParsedProfitRecords(records, 'rule')) {
      parsedError.value = d.error || '规则解析没有识别到金额/项目，请检查文本里是否包含达人、费用和档期'
      showToast('规则解析失败', 'error')
    }
  } catch (e) {
    parsedError.value = e.message
    showToast('请求失败', 'error')
  } finally {
    profitParsing.value = false
    profitParseMode.value = ''
  }
}

function parseAiProfitJson(text) {
  const clean = String(text || '').replace(/\`\`\`json|\`\`\`/g, '').trim()
  const candidates = [clean]
  const arrayMatch = clean.match(/\[[\s\S]*\]/)
  if (arrayMatch) candidates.push(arrayMatch[0])
  const objectMatch = clean.match(/\{[\s\S]*\}/)
  if (objectMatch) candidates.push(objectMatch[0])
  for (const item of candidates) {
    try {
      const parsed = JSON.parse(item)
      if (Array.isArray(parsed)) return parsed
      if (Array.isArray(parsed.records)) return parsed.records
    } catch {}
  }
  return []
}

async function parseProfitTextSmart() {
  if (!profitText.value.trim()) { showToast('请粘贴确认信息', 'error'); return }
  profitParsing.value = true
  profitParseMode.value = 'smart'
  parsedError.value = ''
  parsedRecords.value = []
  try {
    const group = GROUPS.find(g => g.id === activeGroup.value)
    const globalMode = isDataManageView.value || profitImportMode.value === 'total'
    const response = await callMiniMaxChat([
      {
        role: 'system',
        content: '你是毛利录入解析器。只返回 JSON，不要解释。只解析“费用/报价/达人金额”里的账号金额行，不要把推广需求、授权要求、备注条款、编号1/2/3/4/5/6/7解析成记录。若一行同时有报价和实际合作金额，fee 必须取实际合作金额；例如“20000*0.75=15000元”取 15000，order_amount 取 20000。每条包含 account, project, platform, fee, order_amount, schedule, lock_date, note, count。platform 可用 抖音/B站/快手/星广/代做/小红书/视频号。素材代做类 account 用 素材，platform 用 代做。没有月份就用当前筛选月份。'
      },
      {
        role: 'user',
        content: JSON.stringify({
          group: globalMode ? '全量账号池' : (group?.label || ''),
          accounts: globalMode ? allProfitAccounts() : (group?.accounts || []),
          defaultSchedule: defaultProfitSchedule(),
          input: profitText.value
        })
      }
    ])
    const aiRecords = parseAiProfitJson(response)
    const fallbackRecords = localRuleParseProfitText(profitText.value)
    if (!applyParsedProfitRecords(aiRecords.length ? aiRecords : fallbackRecords, 'smart')) {
      parsedError.value = '智能解析没有识别到可写入记录，请补充金额或项目'
      showToast('智能解析失败', 'error')
    }
  } catch (e) {
    const fallbackRecords = localRuleParseProfitText(profitText.value)
    if (!applyParsedProfitRecords(fallbackRecords, 'rule')) {
      parsedError.value = e.message
      showToast('智能解析失败', 'error')
    }
  } finally {
    profitParsing.value = false
    profitParseMode.value = ''
  }
}

const parseProfitText = parseProfitTextRule

function onProfitDrop(e) {
  profitDragOver.value = false
  const file = e.dataTransfer.files[0]
  if (file) handleProfitFile(file)
}

function onProfitFileChange(e) {
  const file = e.target.files[0]
  if (file) handleProfitFile(file)
  e.target.value = ''
}

async function handleProfitFile(file) {
  profitFileName.value = file.name
  profitParsing.value = true
  parsedError.value = ''
  parsedRecords.value = []
  try {
    const buf = await file.arrayBuffer()
    const b64 = arrayBufferToBase64(buf)
    const d = await parseProfitFile(file.name, b64, { year: selectedYear.value, month: selectedMonth.value })
    if (d.records && d.records.length) {
      parsedRecords.value = profitImportMode.value === 'total'
        ? prepareTotalImportRecords(d.records, file.name)
        : d.records.map(r => normalizeProfitRecord(r))
      if (!parsedRecords.value.length) {
        parsedError.value = profitImportMode.value === 'total' ? '总表没有识别到带组别的有效记录' : 'Excel解析失败'
        showToast('解析失败', 'error')
        return
      }
      showToast('解析出 ' + parsedRecords.value.length + ' 条记录，确认后写入', 'success')
    } else {
      parsedError.value = d.error || 'Excel解析失败'
      showToast('解析失败', 'error')
    }
  } catch (e) { parsedError.value = e.message; showToast('请求失败', 'error') }
  finally { profitParsing.value = false }
}

async function onDepartmentImportFileChange(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  await handleDepartmentIncrementalImport(file)
}

async function handleDepartmentIncrementalImport(file) {
  deptImport.fileName = file.name
  deptImport.parsing = true
  parsedError.value = ''
  try {
    const buf = await file.arrayBuffer()
    const b64 = arrayBufferToBase64(buf)
    const parsed = await parseProfitFile(file.name, b64, { year: selectedYear.value, month: selectedMonth.value })
    if (!parsed.records || !parsed.records.length) {
      showToast(parsed.error || 'Excel 没有识别到可导入记录', 'error')
      return
    }

    const records = prepareTotalImportRecords(parsed.records, file.name)
      .map(r => normalizeProfitRecord(r, r.raw || r.source || r.note || '', { preserveSpecialProject: true, preserveAccount: true, allowBlankProject: true }))
    if (!records.length) {
      showToast('总表没有识别到带组别的有效记录', 'error')
      return
    }

    const ok = await confirmAction({
      title: '全部门增量导入',
      message: `将从「${file.name}」增量导入 ${records.length} 条记录。\n只新增 Excel 中数据库没有的内容；数据库里已有但 Excel 没出现的记录会保留，不会删除。`,
      confirmText: '增量导入',
      type: 'primary'
    })
    if (!ok) return

    profitWriting.value = true
    const result = await syncProfitRecords(records, { mode: 'incremental' })
    showToast(
      `增量导入完成：新增 ${result.inserted || 0} 条，已存在跳过 ${result.skipped || 0} 条，保留库内 ${result.preserved || 0} 条`,
      'success'
    )
    const firstSchedule = records.map(item => normalizeProfitSchedule(item.schedule || item.month)).find(Boolean)
    const month = getScheduleMonthNumber(firstSchedule)
    if (month) selectedMonth.value = month
    await loadDepartmentData()
  } catch (e) {
    showToast('全部门增量导入失败：' + (e.message || '未知错误'), 'error')
  } finally {
    deptImport.parsing = false
    profitWriting.value = false
  }
}

async function writeParsedRecords() {
  if (!parsedRecords.value.length) return
  profitWriting.value = true
  try {
    let firstSchedule = ''
    if (profitImportMode.value === 'total' && !isDataManageView.value) {
      const records = parsedRecords.value.map(r => normalizeProfitRecord(r, r.raw || r.source || r.note || '', { preserveSpecialProject: true, preserveAccount: true, allowBlankProject: true }))
      for (const item of records) {
        if (!firstSchedule) firstSchedule = normalizeProfitSchedule(item.schedule || item.month)
      }
      const ok = await confirmAction({
        title: '同步总表',
        message: `将按组别和月份同步 ${records.length} 条记录。\n平台收益、代做、素材代做内容会保留。`,
        confirmText: '同步',
        type: 'danger'
      })
      if (!ok) { profitWriting.value = false; return }
      const result = await syncProfitRecords(records, { mode: 'sync' })
      const month = getScheduleMonthNumber(firstSchedule)
      if (month) selectedMonth.value = month
      showToast(
        '总表已同步 ' + (result.total || records.length) + ' 条，保留平台收益/代做内容',
        'success'
      )
    } else {
      const grpLabel = GROUPS.find(g => g.id === activeGroup.value)?.label || '内容组1'
      for (const raw of parsedRecords.value) {
        const r = normalizeProfitRecord(raw)
        const fee = Number(r.fee) || 0
        const platform = r.platform || '抖音'
        const schedule = normalizeProfitSchedule(r.schedule)
        const margin = Number(r.margin ?? r.profit ?? '') || calcMargin(fee, platform)
        const rowGroup = isDataManageView.value
          ? (normalizeProfitGroup(r.grp || r.group) || inferGroupFromAccount(r.account) || grpLabel)
          : grpLabel
        if (!firstSchedule) firstSchedule = schedule
        await addProfit({
          grp: rowGroup,
          project: r.project || '',
          platform,
          account: r.account || '',
          revenue: fee,
          margin,
          month: schedule,
          remark: r.note || '',
          category: r.business_type || r.category || '一口价',
          business_type: r.business_type || r.category || '一口价',
          entry_source: r.entry_source || (profitFileName.value ? 'excel' : 'ai'),
          origin_group: r.origin_group || '',
          producer_group: r.producer_group || '',
          origin_share: Number(r.origin_share) || 30,
          producer_share: Number(r.producer_share) || 70,
          split_enabled: r.split_enabled ? 1 : 0,
          order_amount: Number(r.order_amount) || 0,
          rebate_amount: Number(r.rebate_amount) || 0,
          final_amount: Number(r.final_amount) || fee,
          projected_margin: Number(r.projected_margin) || margin,
          lock_date: r.lock_date || '',
          publish_date: r.publish_date || '',
          execution_status: r.execution_status || normalizeExecutionStatus('', { 是否发布: r.is_published, 发布日期: r.publish_date, 链接: r.link }),
          is_published: r.is_published ? 1 : 0,
          original_id: r.original_id || '',
          product_line: r.product_line || '',
          link: r.link || '',
          order_no: r.order_no || '',
          crm_order_no: r.crm_order_no || ''
        })
      }
      const month = getScheduleMonthNumber(firstSchedule)
      if (month) selectedMonth.value = month
      showToast('已添加 ' + parsedRecords.value.length + ' 条记录，已切到 ' + (firstSchedule || defaultProfitSchedule()) + ' 查看', 'success')
    }
    parsedRecords.value = []
    profitText.value = ''
    profitFileName.value = ''
    if (isDataManageView.value || isDepartmentView.value) await loadDepartmentData()
    else await loadProfitData()
  } catch(e) {
    showToast('写入失败: ' + e.message, 'error')
  }
  profitWriting.value = false
}

async function pullCurrentProfitsFromWecom() {
  if (feishuPulling.value) return
  const monthText = selectedMonth.value ? `${selectedYear.value}年${selectedMonth.value}月` : `${selectedYear.value}年全部月份`
  const ok = await confirmAction({
    title: '拉取流水',
    message: `将从一口价流水表拉取「${monthText}」数据，并合并更新到本地流水库。\n会新增表内新增的行，也会更新已有行的状态、发布日期、链接等字段；不会删除本地已有但表内没有的记录。`,
    confirmText: '开始拉取',
    type: 'info'
  })
  if (!ok) return
  feishuPulling.value = true
  try {
    const result = await pullProfitsFromWecom({
      year: selectedYear.value,
      month: selectedMonth.value || 0,
      mode: 'merge',
      sourceMode: 'all'
    })
    if (result.error || (result.code && !result.success)) {
      throw new Error(result.error || result.msg || '拉取失败')
    }
    showToast(
      `拉取完成：读取 ${Number(result.source_total || result.total || 0)} 条，新增 ${Number(result.inserted || 0)} 条，更新 ${Number(result.updated || 0)} 条`,
      result.errors && result.errors.length ? 'warning' : 'success'
    )
    if (isDepartmentView.value || isDataManageView.value) await loadDepartmentData({ silent: true })
    else await loadProfitData({ silent: true })
  } catch (e) {
    showToast('拉取失败: ' + (e.message || '未知错误'), 'error')
  } finally {
    feishuPulling.value = false
  }
}

const handledAgentActionIds = new Set()

function replyAgentAction(id, ok, message) {
  window.dispatchEvent(new CustomEvent('usagi:agent-result', {
    detail: { id, ok, message }
  }))
}

function money(value) {
  return '￥' + Math.round(Number(value) || 0).toLocaleString()
}

function summarizeOpsPerformance(group) {
  const summary = profitSummary.value
  const monthLabel = selectedYear.value + '年' + (selectedMonth.value ? selectedMonth.value + '月' : '全部月份')
  const gap = Math.max(0, summary.target - summary.margin)
  const topAccounts = accountBreakdown.value.slice(0, 3)
    .map(item => item.account + ' ' + money(item.amount))
    .join('、') || '暂无账号流水'
  const status = summary.count
    ? (summary.rate >= 100 ? '已经达标' : '还没达标')
    : '当前没有流水记录'
  return [
    '我查了流水看板：' + group.label + ' ' + monthLabel + '业绩' + status + '。',
    '总流水 ' + money(summary.total) + '，毛利 ' + money(summary.margin) + '，目标 ' + money(summary.target) + '，完成率 ' + summary.rate + '%，还差 ' + money(gap) + '。',
    '记录数 ' + summary.count + ' 条；重点账号：' + topAccounts + '。',
    summary.count ? '建议继续看毛利降序明细，优先处理高流水低毛利或临近交付的项目。' : '建议先确认这个月是否还没录入流水，或者档期字段是不是没有写成“' + monthLabel + '”。'
  ].join('\n')
}

function consumePendingAgentAction() {
  try {
    const raw = localStorage.getItem('usagi_pending_ops_action')
    if (!raw) return
    localStorage.removeItem('usagi_pending_ops_action')
    handleAgentAction({ detail: JSON.parse(raw) })
  } catch (e) {}
}

async function handleAgentAction(event) {
  const action = event.detail || {}
  if (action.module !== 'ops') return
  if (action.id && handledAgentActionIds.has(action.id)) return
  if (action.id) handledAgentActionIds.add(action.id)
  const groupId = Number(action.payload?.groupId || 0)
  const group = GROUPS.find(g => g.id === groupId)
  if (!group) {
    replyAgentAction(action.id, false, '没找到这个内容组。')
    return
  }
  try {
    if (action.type === 'ops:monthly-performance') {
      selectedYear.value = Number(action.payload?.year || selectedYear.value)
      selectedMonth.value = Number(action.payload?.month || selectedMonth.value)
      await switchGroup(groupId)
      replyAgentAction(action.id, true, summarizeOpsPerformance(group))
      return
    }
    if (action.type === 'ops:switch-group') {
      await switchGroup(groupId)
      replyAgentAction(action.id, true, '已切到' + group.label + '，并刷新了当前数据。')
    }
  } catch (e) {
    replyAgentAction(action.id, false, '切换失败：' + (e.message || e))
  }
}

onMounted(() => {
  const defaultGroup = resolveCurrentUserGroup()
  if (defaultGroup) {
    activeGroup.value = defaultGroup.id
    isDepartmentView.value = false
  } else {
    isDepartmentView.value = true
  }
  syncTargetDraft()
  loadRemoteProfitTargets()
  if (isDepartmentView.value) {
    loadDepartmentData()
  } else {
    loadProfitData()
    loadDepartmentData({ silent: true })
    loadStrategyItems()
  }
  window.addEventListener('usagi:agent-action', handleAgentAction)
  consumePendingAgentAction()
})

onUnmounted(() => {
  window.removeEventListener('usagi:agent-action', handleAgentAction)
})

// ---- 新增/修改/删除/清空 ----
function currentGroupOption() {
  return GROUPS.find(g => g.id === activeGroup.value)?.label || GROUPS[0]?.label || '内容组1'
}

function makeProfitDraft(overrides = {}) {
  const groupLabel = overrides.组别 || currentGroupOption()
  const platform = overrides.平台 || '抖音一口价'
  const fee = Number(overrides.费用) || 0
  return {
    id: '',
    组别: groupLabel,
    账号: '',
    项目: '',
    类型: '一口价',
    平台: platform,
    档期: defaultProfitSchedule(),
    费用: fee,
    毛利: Number(overrides.毛利) || calcMargin(fee, platform),
    下单金额: Number(overrides.下单金额) || 0,
    返点金额: Number(overrides.返点金额) || 0,
    最终合作价: Number(overrides.最终合作价) || fee,
    预估毛利: Number(overrides.预估毛利) || Number(overrides.毛利) || calcMargin(fee, platform),
    执行状态: '未发布',
    是否发布: false,
    原ID: '',
    锁档日期: '',
    发布日期: '',
    链接: '',
    产品线: '',
    单号: '',
    CRM单号: '',
    备注: '',
    来源: 'manual',
    原组: groupLabel,
    代做组: '',
    原组比例: 30,
    代做比例: 70,
    内部分成: false,
    ...overrides
  }
}

const editModal = reactive({ show: false, mode: 'edit', data: makeProfitDraft(), index: -1 })
const quickSavingIds = ref(new Set())

function closeEditModal() {
  editModal.show = false
}

function syncManualFinancials() {
  if (!editModal.show) return
  const fee = Number(editModal.data.费用) || 0
  editModal.data.最终合作价 = fee
  if (!Number(editModal.data.毛利)) {
    editModal.data.毛利 = calcMargin(fee, editModal.data.平台 || '抖音一口价')
  }
  editModal.data.预估毛利 = Number(editModal.data.毛利) || calcMargin(fee, editModal.data.平台 || '抖音一口价')
}

function syncInternalSplitDefaults() {
  if (!editModal.data.内部分成) return
  editModal.data.类型 = '内部代做'
  editModal.data.原组 = editModal.data.原组 || editModal.data.组别 || currentGroupOption()
  editModal.data.原组比例 = Number(editModal.data.原组比例) || 30
  editModal.data.代做比例 = Number(editModal.data.代做比例) || 70
}

function openCreateModal(overrides = {}) {
  editModal.mode = 'create'
  editModal.index = -1
  editModal.data = makeProfitDraft(overrides)
  editModal.show = true
}

function openCreateNonOnePriceModal() {
  openCreateModal({
    类型: '非一口价',
    平台: '星广联投',
    产品线: '',
    来源: 'manual',
    备注: '非一口价业务'
  })
}

function openEditModal(item) {
  const idx = currentItems.value.findIndex(i => i.id === item.id)
  editModal.mode = 'edit'
  editModal.data = makeProfitDraft({
    ...item,
    组别: item.组别 || currentGroupOption(),
    类型: item.类型 || '一口价',
    来源: item.来源 || 'manual',
    原组: item.原组 || item.组别 || currentGroupOption(),
    代做组: item.代做组 || '',
    原组比例: Number(item.原组比例) || 30,
    代做比例: Number(item.代做比例) || 70,
    内部分成: !!item.内部分成,
    下单金额: Number(item.下单金额) || 0,
    返点金额: Number(item.返点金额) || 0,
    最终合作价: Number(item.费用) || 0,
    预估毛利: Number(item.预估毛利) || Number(item.毛利) || 0,
    执行状态: normalizeExecutionStatus(item.执行状态, item),
    是否发布: normalizeExecutionStatus(item.执行状态, item) !== '未发布',
    原ID: item.原ID || '',
    锁档日期: item.锁档日期 || '',
    发布日期: item.发布日期 || '',
    链接: item.链接 || '',
    产品线: item.产品线 || '',
    单号: item.单号 || '',
    CRM单号: item.CRM单号 || ''
  })
  editModal.index = idx
  editModal.show = true
}

function buildProfitPayloadFromDraft(draft) {
  const fee = Number(draft.费用) || 0
  const platform = draft.平台 || '抖音一口价'
  const businessType = draft.类型 || '一口价'
  const margin = Number(draft.毛利) || calcMargin(fee, platform)
  const splitEnabled = !!draft.内部分成
  const originShare = Math.max(0, Math.min(100, Number(draft.原组比例) || 30))
  const producerShare = Math.max(0, Math.min(100, Number(draft.代做比例) || (100 - originShare)))
  const executionStatus = normalizeExecutionStatus(draft.执行状态, draft)
  const isPublished = isExecutionPublished(executionStatus)
  const link = normalizePublishLink(draft.链接)
  return {
    grp: draft.组别 || currentGroupOption(),
    project: draft.项目 || '',
    platform,
    account: draft.账号 || '',
    revenue: fee,
    margin,
    month: normalizeProfitSchedule(draft.档期),
    remark: draft.备注 || '',
    category: businessType,
    business_type: businessType,
    entry_source: draft.来源 || 'manual',
    origin_group: splitEnabled ? (draft.原组 || draft.组别 || currentGroupOption()) : '',
    producer_group: splitEnabled ? (draft.代做组 || '') : '',
    origin_share: originShare,
    producer_share: producerShare,
    split_enabled: splitEnabled ? 1 : 0,
    order_amount: Number(draft.下单金额) || 0,
    rebate_amount: Number(draft.返点金额) || 0,
    final_amount: Number(draft.最终合作价) || fee,
    projected_margin: Number(draft.预估毛利) || margin,
    lock_date: draft.锁档日期 || '',
    publish_date: draft.发布日期 || '',
    execution_status: executionStatus,
    is_published: isPublished ? 1 : 0,
    original_id: draft.原ID || '',
    link,
    product_line: draft.产品线 || '',
    order_no: draft.单号 || '',
    crm_order_no: draft.CRM单号 || ''
  }
}

function buildProfitPayloadFromModal() {
  return buildProfitPayloadFromDraft(editModal.data)
}

function buildProfitPayloadFromRow(item) {
  return buildProfitPayloadFromDraft(makeProfitDraft({
    ...item,
    组别: item.组别 || currentGroupOption(),
    类型: item.类型 || '一口价',
    来源: item.来源 || 'manual',
    原组: item.原组 || item.组别 || currentGroupOption(),
    代做组: item.代做组 || '',
    原组比例: Number(item.原组比例) || 30,
    代做比例: Number(item.代做比例) || 70,
    内部分成: !!item.内部分成,
    下单金额: Number(item.下单金额) || 0,
    返点金额: Number(item.返点金额) || 0,
    最终合作价: Number(item.最终合作价) || Number(item.费用) || 0,
    预估毛利: Number(item.预估毛利) || Number(item.毛利) || 0,
    执行状态: normalizeExecutionStatus(item.执行状态, item),
    是否发布: normalizeExecutionStatus(item.执行状态, item) !== '未发布',
    原ID: item.原ID || '',
    锁档日期: item.锁档日期 || '',
    发布日期: item.发布日期 || '',
    链接: item.链接 || '',
    产品线: item.产品线 || '',
    单号: item.单号 || '',
    CRM单号: item.CRM单号 || ''
  }))
}

async function saveQuickEdit(item) {
  if (!item?.id || quickSavingIds.value.has(item.id)) return
  syncPublishStatusFromExecution(item)
  quickSavingIds.value = new Set([...quickSavingIds.value, item.id])
  try {
    await updateProfit(item.id, buildProfitPayloadFromRow(item))
    seedGroupDataFromDepartment(departmentItems.value)
  } catch (e) {
    showToast('保存失败: ' + e.message, 'error')
    loadDepartmentData({ silent: true })
  } finally {
    const next = new Set(quickSavingIds.value)
    next.delete(item.id)
    quickSavingIds.value = next
  }
}

function todayDateString() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

async function toggleProfitExecution(item, checked) {
  if (!item) return
  item.执行状态 = checked ? '已发布' : '未发布'
  item.是否发布 = checked
  if (checked && !item.发布日期) item.发布日期 = todayDateString()
  if (!checked) {
    item.发布日期 = ''
    item.链接 = ''
  }
  await saveQuickEdit(item)
}

async function doEditRecord() {
  const payload = buildProfitPayloadFromModal()
  if (!payload.account && !payload.project) {
    showToast('请至少填写账号或项目', 'error')
    return
  }
  try {
    if (editModal.mode === 'create') {
      await addProfit(payload)
    } else {
      await updateProfit(editModal.data.id, payload)
    }
    editModal.show = false
    showToast(editModal.mode === 'create' ? '新增成功' : '修改成功', 'success')
    if (isDepartmentView.value || isDataManageView.value) await loadDepartmentData()
    else await loadProfitData()
  } catch(e) {
    showToast('保存失败: ' + e.message, 'error')
  }
}
async function deleteItem(id) {
  const item = currentItems.value.find(row => row.id === id)
  const ok = await confirmAction({
    title: '删除流水记录',
    message: `确定删除「${item?.项目 || '这条记录'}」？\n删除后会从本地数据库移除。`,
    confirmText: '删除',
    type: 'danger'
  })
  if (!ok) return
  try {
    await deleteProfit(id)
    showToast('已删除', 'success')
    if (isDepartmentView.value || isDataManageView.value) await loadDepartmentData()
    else await loadProfitData()
  } catch(e) {
    showToast('删除失败: ' + e.message, 'error')
  }
}
async function clearAll() {
  const ok = await confirmAction({
    title: '清空当前组流水',
    message: `确定清空「${currentGroupLabel.value}」全部 ${currentItems.value.length} 条记录？\n此操作会逐条删除本地数据库记录，不可恢复。`,
    confirmText: '清空全部',
    type: 'danger'
  })
  if (!ok) return
  try {
    const items = groupData[activeGroup.value]
    for (const item of items) {
      if (item.id) await deleteProfit(item.id)
    }
    showToast('已清空', 'success')
    await loadProfitData()
  } catch(e) {
    showToast('清空失败: ' + e.message, 'error')
  }
}

// ---- AI Chat ----
const aiChat = reactive({
  show: false,
  input: '',
  sending: false,
  history: []
})

function openAiChat() {
  aiChat.show = true
  aiChat.history = []
  aiChat.input = ''
  // Auto send initial query
  const monthStr = selectedYear.value + '年' + (selectedMonth.value ? selectedMonth.value + '月' : '全部月份')
  const items = excludeCancelledRecords(filteredItems.value)
  const total = items.reduce((s, i) => s + (Number(i.费用) || 0), 0)
  const margin = items.reduce((s, i) => s + (Number(i.毛利) || 0), 0)
  const platformStats = {}
  items.forEach(item => {
    const p = item.平台 || '未知'
    platformStats[p] = (platformStats[p] || 0) + (Number(item.费用) || 0)
  })
  const dataSummary = `${currentGroupLabel.value} ${monthStr}数据：共${items.length}条记录，总流水￥${total.toLocaleString()}，总毛利￥${margin.toLocaleString()}。平台分布：${JSON.stringify(platformStats)}`
  aiChat.history.push({ role: 'system', content: `你是乌萨奇，陈的AI数据分析助手。用户会问你关于数据的问题。请基于提供的数据回答。\n\n${dataSummary}` })
  aiChat.history.push({ role: 'assistant', content: `你好！我是AI数据分析助手。我已经加载了${currentGroupLabel.value}的${monthStr}数据（${items.length}条记录）。你可以问我关于这些数据的问题，比如：\n- 这个月的总毛利是多少？\n- 哪个平台的流水最高？\n- 和上月对比有什么变化？` })
}

async function sendAiChat() {
  if (!aiChat.input.trim() || aiChat.sending) return
  const question = aiChat.input.trim()
  aiChat.input = ''
  aiChat.history.push({ role: 'user', content: question })
  aiChat.sending = true
  try {
    const response = await callMiniMaxChat(aiChat.history)
    aiChat.history.push({ role: 'assistant', content: response })
  } catch(e) {
    aiChat.history.push({ role: 'assistant', content: '抱歉，分析时出错了：' + e.message })
  }
  aiChat.sending = false
}
</script>

<style scoped>
.ops-module { display: flex; flex-direction: column; }
.ops-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
.department-board { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
.department-hero {
  display: grid;
  grid-template-columns: 1fr 1.1fr;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: linear-gradient(135deg, rgba(34,197,94,0.08), rgba(6,182,212,0.06) 45%, rgba(245,158,11,0.06));
}
.department-hero-main { display: flex; flex-direction: column; gap: 4px; }
.dept-eyebrow { font-size: 11px; font-weight: 700; color: #22c55e; }
.department-hero-main strong { font-size: 22px; line-height: 1.05; color: var(--text, #e0d8ff); }
.department-hero-main em { font-style: normal; font-size: 12px; color: var(--text-muted); }
.department-hero-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.department-hero-stats div,
.dept-panel {
  background: var(--surface, #1a1a2e);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
}
.department-hero-stats div { padding: 7px 8px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.department-hero-stats span, .dept-panel-title, .rank-main span, .dept-chip-row em, .dept-account-row span { font-size: 11px; color: var(--text-muted); }
.department-hero-stats strong { font-size: 16px; color: var(--text, #e0d8ff); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.department-target-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.department-target-card {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--surface, #1a1a2e);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.target-card-head,
.target-card-main,
.target-card-main label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.target-card-head span,
.target-card-main span,
.department-target-card small {
  font-size: 11px;
  color: var(--text-muted);
}
.target-card-head strong {
  color: #67e8f9;
  font-size: 18px;
}
.target-card-main em {
  min-width: 0;
  font-size: 12px;
  font-style: normal;
  color: var(--text, #e0d8ff);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.department-target-card .target-input {
  width: 132px;
}
.target-progress {
  height: 6px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.18);
  overflow: hidden;
}
.target-progress i {
  display: block;
  height: 100%;
  max-width: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #06b6d4, #22c55e);
}
.target-progress.accent i {
  background: linear-gradient(90deg, #8b5cf6, #f59e0b);
}
.history-compare-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.history-compare-strip article {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--surface, #1a1a2e);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.history-compare-strip span { font-size: 11px; color: var(--text-muted); }
.history-compare-strip strong { font-size: 16px; color: #67e8f9; }
.history-compare-strip em { font-size: 11px; font-style: normal; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.history-compare-note {
  margin-top: -4px;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.4;
}
.dept-import-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid rgba(34,197,94,0.32);
  border-radius: 8px;
  background:
    linear-gradient(135deg, rgba(34,197,94,0.12), rgba(6,182,212,0.07)),
    var(--surface, #1a1a2e);
}
.dept-import-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.dept-import-copy strong {
  color: #22c55e;
  font-size: 13px;
}
.dept-import-copy span,
.dept-import-copy em {
  color: var(--text-muted);
  font-size: 11px;
  font-style: normal;
}
.dept-import-drop {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 176px;
  padding: 8px 12px;
  border: 1px solid rgba(34,197,94,0.42);
  border-radius: 8px;
  color: #07140f;
  background: linear-gradient(135deg, #22c55e, #67e8f9);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  overflow: hidden;
}
.dept-import-drop.busy {
  opacity: 0.72;
  cursor: wait;
}
.dept-import-drop input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.department-grid { display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 8px; }
.dept-panel { padding: 8px; min-width: 0; }
.dept-panel.wide { grid-column: 1 / -1; }
.dept-list-panel { min-height: 0; display: flex; flex-direction: column; }
.dept-panel-title { margin-bottom: 6px; font-size: 12px; font-weight: 700; color: var(--primary-light, #b47fff); }
.podium-panel { min-height: 376px; padding-bottom: 18px; }
.dept-podium { display: grid; grid-template-columns: minmax(0, 1.18fr) minmax(150px, 0.82fr); gap: 8px; align-items: stretch; }
.dept-podium-stage {
  position: relative;
  min-height: 310px;
  overflow: hidden;
  border-radius: 8px;
  background: #fff;
  border: 1px solid rgba(148,163,184,0.16);
}
.dept-podium-stage img {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center bottom;
  pointer-events: none;
  filter: drop-shadow(0 10px 18px rgba(92, 62, 20, .16));
}
.podium-nameplate {
  position: absolute;
  z-index: 1;
  width: 15.5%;
  min-width: 62px;
  min-height: 28px;
  display: grid;
  place-items: center;
  padding: 3px 6px;
  border: 1px solid rgba(255,255,255,0.72);
  border-radius: 12px;
  background: rgba(255,255,255,0.76);
  box-shadow: 0 6px 16px rgba(35,23,12,0.12);
  text-align: center;
  pointer-events: none;
}
.podium-nameplate.rank-1 { left: 42.8%; top: 34%; }
.podium-nameplate.rank-2 { left: 26.2%; top: 44%; }
.podium-nameplate.rank-3 { right: 24.6%; top: 44%; }
.podium-nameplate strong,
.podium-nameplate span,
.podium-mini-row span {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.podium-nameplate strong { color: #3a2418; font-size: 11px; line-height: 1.15; }
.podium-nameplate span { color: #c77913; font-size: 9px; font-weight: 800; }
.podium-static-name {
  position: absolute;
  z-index: 1;
  width: 15%;
  min-width: 58px;
  min-height: 24px;
  display: grid;
  place-items: center;
  padding: 3px 6px;
  border: 1px solid rgba(255,255,255,0.72);
  border-radius: 11px;
  background: rgba(255,255,255,0.78);
  box-shadow: 0 6px 14px rgba(35,23,12,0.1);
  color: #3a2418;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.15;
  text-align: center;
  pointer-events: none;
}
.podium-static-name.bottom-left { left: 20.5%; top: 66%; }
.podium-static-name.bottom-center { left: 42.7%; top: 63.5%; }
.podium-static-name.bottom-right { right: 19.5%; top: 65%; }
.podium-mini-rank { min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.podium-mini-row {
  min-width: 0;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto auto;
  gap: 5px 7px;
  align-items: center;
  padding: 6px 7px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 7px;
  background: var(--bg-card, #12122a);
}
.podium-mini-row b { color: #facc15; font-size: 11px; }
.podium-mini-row span { color: var(--text, #e0d8ff); font-size: 12px; font-weight: 700; }
.podium-mini-row em { color: #22c55e; font-size: 11px; font-style: normal; font-weight: 800; white-space: nowrap; }
.podium-mini-row small { color: #facc15; font-size: 10px; font-weight: 800; white-space: nowrap; }
.podium-mini-row i { grid-column: 1 / -1; height: 5px; overflow: hidden; border-radius: 999px; background: var(--surface2, #1e1e3a); }
.podium-mini-row u { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #facc15, #22c55e); }
.radar-wrap { display: grid; grid-template-columns: minmax(0, 1fr) 118px; gap: 8px; align-items: center; }
.radar-svg { width: 100%; max-width: 230px; height: auto; display: block; margin: 0 auto; }
.radar-ring { fill: none; stroke-width: 1; stroke: rgba(148,163,184,0.15); }
.radar-ring-2 { stroke: rgba(148,163,184,0.22); }
.radar-ring-3 { stroke: rgba(148,163,184,0.3); }
.radar-axis { stroke: rgba(96,165,250,0.35); stroke-width: 1; }
.radar-area { fill: rgba(34,197,94,0.18); stroke: rgba(34,197,94,0.85); stroke-width: 2; }
.radar-dot { fill: #22c55e; stroke: #0f172a; stroke-width: 1.5; }
.radar-label { font-size: 10px; fill: var(--text-muted); dominant-baseline: middle; }
.radar-score-list { display: grid; gap: 4px; }
.radar-score {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 7px;
  background: var(--bg-card, #12122a);
  border-radius: 7px;
  border: 1px solid var(--border, #2a2a4a);
}
.radar-score span { white-space: nowrap; }
.radar-score strong { color: #22c55e; }
.dept-ranking, .dept-chip-list, .dept-project-grid, .dept-account-grid { display: flex; flex-direction: column; gap: 6px; }
.dept-list-panel .dept-project-grid,
.dept-list-panel .dept-account-grid {
  max-height: 292px;
  overflow-y: auto;
  padding-right: 2px;
}
.dept-list-panel .dept-project-grid::-webkit-scrollbar,
.dept-list-panel .dept-account-grid::-webkit-scrollbar { width: 5px; }
.dept-list-panel .dept-project-grid::-webkit-scrollbar-thumb,
.dept-list-panel .dept-account-grid::-webkit-scrollbar-thumb {
  background: rgba(148,163,184,0.28);
  border-radius: 999px;
}
.dept-rank-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px 10px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(42,42,74,0.4);
}
.dept-rank-row:last-child { border-bottom: none; }
.rank-main { display: flex; flex-direction: column; gap: 2px; }
.rank-main strong, .dept-account-row strong, .project-title { color: var(--text, #e0d8ff); font-size: 13px; }
.rank-money, .dept-account-row em, .dept-project-row strong { color: #22c55e; font-style: normal; font-weight: 700; }
.rank-bar { grid-column: 1 / -1; height: 5px; border-radius: 999px; background: var(--surface2, #1e1e3a); overflow: hidden; }
.rank-bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #22c55e, #06b6d4); }
.dept-chip-row {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto auto;
  gap: 6px 8px;
  align-items: center;
  padding: 6px 8px;
  background: var(--bg-card, #12122a);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 7px;
}
.dept-chip-row strong { color: var(--text, #e0d8ff); font-size: 12px; }
.dept-chip-row em { font-style: normal; color: var(--primary-light, #b47fff); }
.dept-project-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 42px 84px;
  gap: 6px 8px;
  align-items: center;
  padding: 6px 8px;
  background: var(--bg-card, #12122a);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 7px;
}
.dept-project-row span { font-size: 12px; color: var(--text-muted); }
.dept-project-row .rank-bar { display: none; }
.project-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dept-account-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 64px 84px;
  gap: 6px 8px;
  align-items: center;
  padding: 6px 8px;
  background: var(--bg-card, #12122a);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 7px;
}
.dept-account-row strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.matrix-panel { padding-bottom: 9px; }
.matrix-summary {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: -2px 0 6px;
}
.matrix-summary span {
  padding: 4px 8px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 999px;
  background: var(--bg-card, #12122a);
  color: var(--text-muted);
  font-size: 10px;
}
.platform-matrix {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.matrix-tile {
  padding: 8px;
  background: var(--bg-card, #12122a);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 7px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.matrix-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: baseline;
}
.matrix-head strong {
  font-size: 12px;
  color: var(--text, #e0d8ff);
}
.matrix-head span,
.matrix-meta {
  font-size: 10px;
  color: var(--text-muted);
}
.matrix-money {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.05;
  color: #22c55e;
}
.matrix-bar {
  height: 5px;
  border-radius: 999px;
  background: var(--surface2, #1e1e3a);
  overflow: hidden;
}
.matrix-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #22c55e, #06b6d4);
  border-radius: inherit;
}
.matrix-unmatched {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 6px;
}
.matrix-unmatched span {
  padding: 4px 7px;
  border-radius: 7px;
  background: rgba(245,158,11,0.08);
  border: 1px solid rgba(245,158,11,0.18);
  color: #d97706;
  font-size: 10px;
}
.module-page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.module-page-header h2 { margin: 0; font-size: 20px; color: var(--primary, #7b2fff); font-weight: 700; }
.ai-chat-btn { padding: 6px 14px; border-radius: 8px; border: 1px solid var(--border, #2a2a4a); background: var(--surface2, #1e1e3a); color: var(--text, #e0d8ff); font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all 0.15s; }
.ai-chat-btn:hover { background: var(--primary, #7b2fff); border-color: var(--primary, #7b2fff); }
.ai-chat-modal { width: 560px; max-height: 80vh; display: flex; flex-direction: column; }
.ai-chat-intro { font-size: 12px; color: var(--text-muted); padding: 8px 12px; background: var(--surface2, #1e1e3a); border-radius: 8px; margin-bottom: 12px; }
.ai-chat-history { flex: 1; overflow-y: auto; max-height: 300px; display: flex; flex-direction: column; gap: 10px; padding: 4px; }
.chat-msg { display: flex; flex-direction: column; }
.chat-msg.user { align-items: flex-end; }
.chat-msg.assistant { align-items: flex-start; }
.chat-bubble { padding: 8px 12px; border-radius: 10px; font-size: 13px; line-height: 1.5; max-width: 85%; }
.chat-msg.user .chat-bubble { background: var(--primary, #7b2fff); color: #fff; }
.chat-msg.assistant .chat-bubble { background: var(--surface2, #1e1e3a); color: var(--text, #e0d8ff); }
.chat-msg.system { display: none; }
.ai-chat-input { display: flex; gap: 8px; margin-top: 12px; }
.ai-chat-input .inp { flex: 1; }
.group-tabs { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap; }
.group-tab { padding: 6px 14px; border-radius: 7px; border: 1px solid var(--border, #2a2a4a); background: var(--surface, #1a1a2e); color: var(--text-dim, #9d98b0); font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all 0.15s; }
.group-tab:hover { border-color: var(--primary, #7b2fff); color: var(--primary-light, #b47fff); }
.group-tab.active { background: var(--primary, #7b2fff); border-color: var(--primary, #7b2fff); color: #fff; }
.manage-tab { margin-left: auto; border-color: rgba(34,197,94,0.32); color: #22c55e; }
.manage-tab.active { background: linear-gradient(135deg, #16a34a, #06b6d4); border-color: transparent; color: #07140f; }
.year-month-bar {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 12px;
  padding: 0;
  flex-wrap: wrap;
}
.year-month-bar::before {
  content: '统计周期';
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  margin-right: 0;
}
.ym-select {
  width: auto;
  min-width: 74px;
  max-width: 92px;
  padding: 4px 7px;
  font-size: 11px;
  border-radius: 7px;
}
.ym-info {
  font-size: 11px;
  color: var(--text-muted);
  padding: 4px 8px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 999px;
  background: var(--surface2, #1e1e3a);
}
.target-editor {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  padding: 5px 8px 5px 10px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--surface2, #1e1e3a);
}
.target-editor span {
  font-size: 12px;
  font-weight: 700;
  color: var(--primary-light, #b47fff);
  white-space: nowrap;
}
.target-input {
  width: 128px;
  padding: 5px 8px;
  font-size: 12px;
  text-align: right;
}
.strategy-board {
  margin-bottom: 12px;
  padding: 14px;
  border: 1px solid rgba(245, 158, 11, 0.28);
  border-radius: 12px;
  background:
    linear-gradient(135deg, rgba(245, 158, 11, 0.08), transparent 42%),
    var(--surface, #1a1a2e);
}
.strategy-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
}
.strategy-board.collapsed {
  padding-block: 10px;
}
.strategy-board.collapsed .strategy-heading {
  margin-bottom: 0;
}
.strategy-heading > div {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: baseline;
  gap: 3px 9px;
}
.strategy-heading strong { font-size: 15px; color: var(--text, #f4f0ff); }
.strategy-heading small {
  grid-column: 2;
  color: var(--text-muted, #88829b);
  font-size: 11px;
}
.strategy-kicker {
  grid-row: 1 / span 2;
  align-self: stretch;
  display: flex;
  align-items: center;
  padding-right: 9px;
  border-right: 2px solid #f59e0b;
  color: #f59e0b;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
}
.strategy-progress {
  flex: none;
  padding: 5px 9px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.13);
  color: #fbbf24;
  font-size: 11px;
  font-weight: 700;
}
.strategy-progress.done { background: rgba(34, 197, 94, 0.14); color: #22c55e; }
.strategy-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-muted, #88829b);
  cursor: pointer;
}
.strategy-toggle-icon {
  min-width: 42px;
  font-size: 11px;
  font-weight: 700;
  text-align: right;
}
.strategy-toggle:hover .strategy-toggle-icon { color: var(--text, #f4f0ff); }
.strategy-item,
.strategy-add {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 38px;
}
.strategy-item + .strategy-item { border-top: 1px dashed rgba(148, 163, 184, 0.13); }
.strategy-check { flex: none; cursor: pointer; }
.strategy-check input { position: absolute; opacity: 0; pointer-events: none; }
.strategy-check span {
  display: block;
  width: 18px;
  height: 18px;
  border: 1.5px solid #f59e0b;
  border-radius: 6px;
  transition: 0.15s ease;
}
.strategy-check input:checked + span { background: #22c55e; border-color: #22c55e; }
.strategy-check input:checked + span::after {
  content: '';
  display: block;
  width: 8px;
  height: 4px;
  margin: 4px 0 0 4px;
  border-left: 2px solid #fff;
  border-bottom: 2px solid #fff;
  transform: rotate(-45deg);
}
.strategy-content {
  flex: 1;
  min-width: 0;
  padding: 7px 2px;
  border: 0;
  border-bottom: 1px solid transparent;
  outline: none;
  background: transparent;
  color: var(--text, #f4f0ff);
  font: inherit;
  font-size: 13px;
}
.strategy-content:focus { border-bottom-color: rgba(245, 158, 11, 0.55); }
.strategy-item.completed .strategy-content { color: var(--text-muted, #88829b); text-decoration: line-through; }
.strategy-delete {
  border: 0;
  background: transparent;
  color: var(--text-muted, #88829b);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  opacity: 0.55;
}
.strategy-delete:hover { color: #ef4444; opacity: 1; }
.strategy-add { margin-top: 8px; padding-top: 10px; border-top: 1px solid rgba(245, 158, 11, 0.18); }
.strategy-add .inp { flex: 1; min-width: 0; }
.strategy-empty { padding: 10px 0 2px; color: var(--text-muted, #88829b); font-size: 12px; }
.data-manage-board {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}
.data-manage-toolbar,
.data-manage-quickbar,
.data-manage-import,
.data-manage-export,
.data-manage-tools,
.data-manage-editor,
.data-manage-table {
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 10px;
  background: var(--surface, #1a1a2e);
}
.data-manage-toolbar {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
}
.data-manage-title {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.data-manage-title span {
  color: #22c55e;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .08em;
}
.data-manage-title strong {
  color: var(--text, #e0d8ff);
  font-size: 16px;
}
.data-manage-title em,
.data-manage-import-head span,
.data-manage-export > div:first-child span {
  color: var(--text-muted);
  font-size: 12px;
  font-style: normal;
}
.data-manage-compact-stats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: center;
}
.data-manage-compact-stats span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 26px;
  padding: 0 8px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 999px;
  background: var(--bg-card, #12122a);
  color: var(--text-muted);
  font-size: 11px;
  white-space: nowrap;
}
.data-manage-compact-stats b {
  color: #22c55e;
  font-size: 12px;
}
.data-manage-kpis {
  grid-column: 1 / -1;
  grid-row: 2;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.data-manage-kpis article {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid rgba(42,42,74,0.78);
  border-radius: 8px;
  background: var(--bg-card, #12122a);
  display: grid;
  gap: 3px;
}
.data-manage-kpis article.primary {
  border-color: rgba(34,197,94,0.35);
  background: rgba(34,197,94,0.08);
}
.data-manage-kpis span {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}
.data-manage-kpis strong {
  overflow: hidden;
  color: var(--text, #e0d8ff);
  font-size: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.data-manage-kpis article.primary strong {
  color: #22c55e;
}
.data-manage-kpis em {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.data-manage-actions {
  grid-column: 2;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: nowrap;
  white-space: nowrap;
}
.data-manage-actions .btn.active {
  background: var(--primary, #7b2fff);
  border-color: var(--primary, #7b2fff);
  color: #fff;
}
.data-manage-quickbar {
  display: grid;
  grid-template-columns: 130px minmax(220px, 1fr) 130px 120px 132px auto;
  gap: 8px;
  align-items: end;
  padding: 8px 10px;
}
.data-manage-quickbar label {
  min-width: 0;
  display: grid;
  gap: 4px;
}
.data-manage-quickbar label span {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}
.data-manage-quickbar .inp {
  min-height: 32px;
  padding: 6px 8px;
  font-size: 12px;
}
.filter-segments {
  display: inline-grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  min-height: 32px;
  padding: 2px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--bg-card, #12122a);
}
.filter-segments button {
  min-width: 0;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.filter-segments button.active {
  background: var(--primary, #7b2fff);
  color: #fff;
}
.data-manage-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.data-manage-summary article {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 10px;
  background: var(--bg-card, #12122a);
  display: grid;
  gap: 4px;
}
.data-manage-summary span {
  color: var(--text-muted);
  font-size: 11px;
}
.data-manage-summary strong {
  overflow: hidden;
  color: #22c55e;
  font-size: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.data-manage-filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(132px, 1fr));
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 12px;
  background: var(--surface, #1a1a2e);
}
.data-manage-panel {
  box-shadow: inset 0 1px rgba(255,255,255,0.04);
}
.data-manage-editor {
  padding: 10px;
}
.data-manage-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.data-manage-editor-head > div {
  display: grid;
  gap: 3px;
}
.data-manage-editor-head span {
  color: #22c55e;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .08em;
}
.data-manage-editor-head strong {
  color: var(--text, #e0d8ff);
  font-size: 15px;
}
.modal-form.inline-profit-form {
  display: grid;
  grid-template-columns: 118px 140px minmax(180px, 1fr) repeat(3, minmax(120px, .75fr));
  gap: 9px;
}
.inline-profit-form .mf-row,
.inline-profit-form .mf-split-grid {
  min-width: 0;
}
.inline-profit-form .mf-wide {
  grid-column: span 2;
}
.inline-profit-form .inp {
  min-height: 32px;
  padding: 6px 8px;
  font-size: 12px;
}
.inline-check {
  min-height: 32px;
  align-self: end;
  padding: 0 8px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--bg-card, #12122a);
}
.inline-actions {
  justify-content: flex-end;
  margin-top: 10px;
}
.data-manage-filters label,
.data-manage-import-head,
.data-manage-export > div:first-child {
  min-width: 0;
}
.data-manage-filters label {
  display: grid;
  gap: 5px;
}
.data-manage-filters label span,
.data-manage-import-head strong,
.data-manage-export > div:first-child strong {
  color: var(--primary-light, #b47fff);
  font-size: 12px;
  font-weight: 800;
}
.range-inputs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.data-manage-filter-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  align-self: end;
}
.data-manage-filter-summary span {
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  padding: 0 9px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 999px;
  color: var(--text-muted);
  background: var(--bg-card, #12122a);
  font-size: 11px;
}
.data-manage-import {
  padding: 10px;
}
.data-manage-tools {
  display: grid;
  grid-template-columns: minmax(150px, .25fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 10px;
}
.data-manage-tools > div:first-child {
  display: grid;
  gap: 3px;
}
.data-manage-tools strong {
  color: var(--primary-light, #b47fff);
  font-size: 12px;
  font-weight: 800;
}
.data-manage-tools span {
  color: var(--text-muted);
  font-size: 12px;
}
.data-manage-tool-grid {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.data-manage-import-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.data-manage-import-head > div:first-child {
  display: grid;
  gap: 3px;
}
.data-manage-textarea {
  min-height: 108px;
  resize: vertical;
  line-height: 1.6;
}
.manage-preview {
  margin-top: 10px;
}
.data-manage-export {
  display: grid;
  gap: 10px;
  padding: 10px;
}
.export-field-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 8px;
}
.export-field-grid label {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 8px;
  background: var(--bg-card, #12122a);
  color: var(--text, #e0d8ff);
  font-size: 12px;
}
.export-field-grid input {
  width: 14px;
  height: 14px;
  accent-color: var(--primary, #7b2fff);
}
.export-field-grid span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.export-field-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.data-manage-table {
  overflow-x: auto;
  min-height: 58vh;
  max-height: calc(100vh - 250px);
  overflow-y: auto;
}
.data-manage-head,
.data-manage-row {
  display: grid;
  grid-template-columns: 88px 78px 92px minmax(170px, 1.1fr) 92px 98px 84px 92px 92px 92px minmax(150px, .85fr) 132px;
  gap: 8px;
  align-items: center;
  min-width: 1320px;
  padding: 10px 12px;
}
.data-manage-head {
  position: sticky;
  top: 0;
  z-index: 1;
  border-bottom: 1px solid var(--border, #2a2a4a);
  background: var(--surface2, #1e1e3a);
  color: var(--primary-light, #b47fff);
  font-size: 12px;
  font-weight: 800;
}
.table-filter-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.table-filter-cell span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--primary-light, #b47fff);
  font-size: 12px;
  font-weight: 800;
}
.table-filter-cell input,
.table-filter-cell select {
  width: 100%;
  min-width: 0;
  height: 26px;
  padding: 3px 7px;
  border: 1px solid rgba(124,47,255,0.22);
  border-radius: 7px;
  background: var(--bg-card, #12122a);
  color: var(--text, #e0d8ff);
  font: inherit;
  font-size: 11px;
  outline: none;
  box-sizing: border-box;
}
.table-filter-cell input::placeholder {
  color: rgba(224,216,255,0.42);
}
.table-filter-cell input:focus,
.table-filter-cell select:focus {
  border-color: rgba(124,47,255,0.72);
}
.table-filter-actions {
  display: flex;
  align-items: end;
  justify-content: center;
  min-height: 44px;
}
.data-manage-row {
  border-bottom: 1px solid rgba(42,42,74,0.42);
  color: var(--text, #e0d8ff);
  font-size: 12px;
}
.data-manage-row:last-child { border-bottom: 0; }
.data-manage-row:hover { background: rgba(255,255,255,0.03); }
.data-manage-row.saving {
  background: rgba(34,197,94,0.06);
}
.data-manage-row > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.editable-row > span {
  overflow: visible;
}
.grid-edit {
  width: 100%;
  min-width: 0;
  height: 30px;
  padding: 5px 7px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text, #e0d8ff);
  font: inherit;
  outline: none;
}
.grid-edit:hover,
.grid-edit:focus {
  border-color: rgba(124,47,255,0.45);
  background: var(--bg-card, #12122a);
}
.grid-edit.amount-input {
  color: var(--success-text);
  font-weight: 800;
  text-align: right;
}
.grid-edit.amount-input.accent {
  color: #fbbf24;
}
.grid-edit.status-edit {
  color: var(--text, #e0d8ff);
}
.grid-edit.link-edit {
  font-size: 11px;
}
.grid-edit.link-edit.compact {
  min-width: 0;
  width: 100%;
}
.data-manage-row .amount {
  color: var(--success-text);
  font-weight: 800;
  text-align: right;
}
.data-manage-row .amount.accent {
  color: #fbbf24;
}
.publish-ok,
.publish-pending {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 52px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
}
.publish-ok {
  background: rgba(34,197,94,0.14);
  color: #22c55e;
}
.publish-pending {
  background: rgba(245,158,11,0.13);
  color: #f59e0b;
}
@media (max-width: 760px) {
  .ym-select {
    flex: 0 0 auto;
  }
  .target-editor {
    width: 100%;
    margin-left: 0;
    justify-content: space-between;
  }
  .target-input {
    flex: 0 1 160px;
  }
  .strategy-heading { align-items: flex-start; }
  .strategy-heading > div { grid-template-columns: 1fr; }
  .strategy-kicker { display: none; }
  .strategy-heading small { grid-column: 1; }
  .strategy-add { align-items: stretch; flex-direction: column; }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
  .kpi-goal {
    grid-template-columns: 82px minmax(0, 1fr);
  }
  .ops-grid,
  .profit-input-area,
  .department-hero,
  .department-grid,
  .dept-podium,
  .radar-wrap {
    grid-template-columns: 1fr;
  }
  .department-hero-stats { grid-template-columns: 1fr 1fr; }
  .dept-import-card { grid-template-columns: 1fr; }
  .dept-import-drop { width: 100%; }
  .dept-panel.wide { grid-column: auto; }
  .platform-matrix { grid-template-columns: 1fr 1fr; }
  .matrix-money { font-size: 16px; }
  .manage-tab { margin-left: 0; }
  .data-manage-toolbar,
  .data-manage-import-head {
    flex-direction: column;
    align-items: stretch;
  }
  .data-manage-toolbar,
  .data-manage-quickbar,
  .inline-profit-form {
    grid-template-columns: 1fr;
  }
  .inline-profit-form .mf-wide {
    grid-column: auto;
  }
  .data-manage-summary,
  .data-manage-filters,
  .export-field-grid {
    grid-template-columns: 1fr;
  }
}
.diff-up { color: var(--success-text); font-weight: 700; }
.diff-down { color: #f87171; font-weight: 700; }
.kpi-grid {
  display: grid;
  grid-template-columns: 1.25fr repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.kpi-card {
  min-width: 0;
  background: var(--surface, #1a1a2e);
  border: 1px solid var(--border, #2a2a4a);
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kpi-goal {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  align-items: center;
  gap: 14px;
}
.kpi-ring {
  width: 86px;
  height: 86px;
  border-radius: 50%;
  background: conic-gradient(var(--success-text, #22c55e) 0 var(--kpi-rate), var(--surface2, #1e1e3a) var(--kpi-rate) 100%);
  display: grid;
  place-items: center;
  position: relative;
}
.kpi-ring::after {
  content: '';
  position: absolute;
  inset: 10px;
  border-radius: 50%;
  background: var(--surface, #1a1a2e);
}
.kpi-ring span {
  position: relative;
  z-index: 1;
  font-size: 20px;
  font-weight: 800;
  color: var(--text, #e0d8ff);
}
.kpi-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kpi-label {
  font-size: 11px;
  color: var(--text-muted);
}
.kpi-card strong {
  font-size: 22px;
  line-height: 1.1;
  color: var(--text, #e0d8ff);
}
.kpi-goal strong {
  color: var(--success-text, #22c55e);
}
.kpi-card em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.ops-card { background: var(--surface, #1a1a2e); border: 1px solid var(--border, #2a2a4a); border-radius: 12px; padding: 16px; }
.ops-card.wide { grid-column: 1 / -1; }
.card-title { font-size: 13px; font-weight: 700; color: var(--primary-light, #b47fff); margin-bottom: 12px; }
.card-sub { font-size: 10px; font-weight: 500; color: var(--text-muted); }
.calc-form { display: flex; flex-direction: column; gap: 12px; }
.form-row { display: flex; flex-direction: column; gap: 5px; }
.form-row label { font-size: 12px; font-weight: 600; color: var(--primary-light, #b47fff); }
.inp { width: 100%; background: var(--surface2, #1e1e3a); border: 1px solid var(--border, #2a2a4a); border-radius: 8px; padding: 8px 12px; color: var(--text, #e0d8ff); font-size: 13px; font-family: inherit; outline: none; box-sizing: border-box; transition: border-color 0.15s; }
.inp:focus { border-color: var(--primary, #7b2fff); }
select.inp { cursor: pointer; }
.calc-result { margin-top: 16px; background: var(--bg-card, #12122a); border-radius: 10px; padding: 14px; border: 1px solid var(--border, #2a2a4a); }
.result-row { display: flex; justify-content: space-between; font-size: 12px; color: var(--text, #e0d8ff); padding: 3px 0; }
.result-row span:first-child { color: var(--text-muted); }
.result-divider { height: 1px; background: var(--border, #2a2a4a); margin: 8px 0; }
.result-highlight { font-size: 15px; font-weight: 700; color: var(--success-text); }
.rules-list { display: flex; flex-direction: column; gap: 10px; }
.rule-item { display: grid; grid-template-columns: 110px 50px 1fr; align-items: center; gap: 10px; padding: 10px 12px; background: var(--bg-card, #12122a); border-radius: 8px; border: 1px solid var(--border, #2a2a4a); }
.rule-type { font-size: 12px; font-weight: 600; color: var(--text, #e0d8ff); }
.rule-rate { font-size: 14px; font-weight: 700; color: var(--success-text); text-align: center; }
.rule-desc { font-size: 11px; color: var(--text-muted); }
.rule-note { margin-top: 10px; padding: 8px 10px; background: rgba(234,179,8,0.08); border: 1px solid rgba(234,179,8,0.2); border-radius: 8px; font-size: 11px; color: #eab308; display: flex; gap: 6px; }
.summary-stats { display: flex; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
.stat-item { background: var(--bg-card, #12122a); border: 1px solid var(--border, #2a2a4a); border-radius: 10px; padding: 12px 18px; display: flex; flex-direction: column; gap: 4px; min-width: 100px; }
.stat-label { font-size: 11px; color: var(--text-muted); }
.stat-value { font-size: 18px; font-weight: 700; color: var(--text, #e0d8ff); }
.stat-value.goal { color: #eab308; }
.stat-value.done { color: var(--success-text); }
.stat-value.accent { color: var(--success-text); }
.stat-value.pending { color: #eab308; }
.profit-bar-wrap { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.profit-bar { flex: 1; height: 8px; background: var(--surface2, #1e1e3a); border-radius: 4px; overflow: hidden; }
.profit-bar-fill { height: 100%; background: linear-gradient(90deg, var(--primary, #7b2fff), var(--success-text)); border-radius: 4px; transition: width 0.4s ease; }
.profit-bar-label { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.profit-table {
  display: flex;
  flex-direction: column;
  background: var(--panel-bg, #12122a);
  border-radius: 6px;
  min-width: 0;
  overflow-x: auto;
}
.pt-head,
.pt-row {
  display: grid;
  grid-template-columns: minmax(220px, 1.3fr) minmax(130px, .75fr) 128px 124px 104px 104px 96px minmax(190px, 1fr) 120px;
  min-width: 1220px;
  gap: 8px;
  align-items: center;
}
.pt-head { padding: 10px 12px; font-size: 13px; font-weight: 600; color: var(--primary-light, #b47fff); border-bottom: 1px solid var(--border, #2a2a4a); background: var(--surface2, #1e1e3a); }
.pt-head .table-filter-actions {
  min-height: 44px;
}
.pt-row { padding: 8px 12px; font-size: 13px; color: var(--text, #e0d8ff); border-bottom: 1px solid rgba(42,42,74,0.4); }
.pt-row:last-child { border-bottom: none; }
.pt-row:hover { background: rgba(255,255,255,0.03); }
.pt-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pt-actions { display: flex; gap: 4px; align-items: center; justify-content: center; }
.btn-op { padding: 4px 8px; border-radius: 4px; font-size: 13px; cursor: pointer; font-family: inherit; border: none; transition: all 0.15s; }
.btn-edit { background: transparent; color: var(--text-muted); }
.btn-edit:hover { background: var(--accent-soft); color: var(--primary, #7b2fff); }
.btn-del { background: transparent; color: var(--text-muted); }
.btn-del:hover { background: rgba(239,68,68,0.2); color: #f87171; }
.btn-link { background: rgba(59,130,246,0.14); color: #60a5fa; border: 1px solid rgba(96,165,250,0.28); }
.btn-link:hover { background: rgba(59,130,246,0.24); color: #93c5fd; }
.pt-row .amount { color: var(--success-text); font-weight: 600; text-align: right; }
.pt-row .amount.accent { color: #fbbf24; font-weight: 700; }
.type-cell {
  min-width: 0;
}
.execution-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, .28);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.execution-check input {
  width: 13px;
  height: 13px;
  accent-color: var(--success-text);
}
.execution-check.done {
  border-color: rgba(34, 197, 94, .35);
  background: rgba(34, 197, 94, .12);
  color: var(--success-text);
}
.execution-check.cancelled {
  border-color: rgba(239, 68, 68, .38);
  background: rgba(239, 68, 68, .1);
  color: #dc2626;
  cursor: default;
}
.execution-check.cancelled input { accent-color: #dc2626; }
.loading-text { font-size: 13px; color: var(--text-muted); padding: 16px 0; text-align: center; }
.refresh-btn { margin-top: 10px; }
.entry-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 12px;
  border: 1px dashed var(--border, #2a2a4a);
  border-radius: 10px;
  background: var(--bg-card, #12122a);
  color: var(--text, #e0d8ff);
  cursor: pointer;
  font-family: inherit;
}
.entry-toggle strong {
  font-size: 14px;
}
.entry-toggle span {
  color: var(--primary-light, #b47fff);
  font-size: 12px;
}
.import-mode-switch {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}
.import-mode-switch .btn {
  padding-inline: 12px;
}
.import-mode-switch .btn.active {
  background: var(--primary, #7b2fff);
  border-color: var(--primary, #7b2fff);
  color: #fff;
}
.profit-input-area { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
.pi-col { display: flex; flex-direction: column; gap: 8px; }
.pi-label { font-size: 11px; font-weight: 600; color: var(--primary-light, #b47fff); }
.pi-textarea { resize: none; min-height: 100px; line-height: 1.6; }
.parse-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.parse-actions .btn { width: 100%; padding-left: 10px; padding-right: 10px; }
.drop-zone { position: relative; border: 2px dashed var(--border, #2a2a4a); border-radius: 10px; padding: 18px 14px; text-align: center; cursor: pointer; transition: border-color 0.2s, background 0.2s; background: var(--surface2, #1e1e3a); }
.drop-zone:hover, .drop-zone.drag-over { border-color: var(--primary, #7b2fff); background: var(--accent-soft); }
.dz-icon { font-size: 22px; margin-bottom: 6px; }
.dz-text { font-size: 12px; font-weight: 600; color: var(--text, #e0d8ff); margin-bottom: 3px; }
.dz-hint { font-size: 10px; color: var(--text-muted); }
.dz-input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }
.dz-filename { font-size: 12px; color: var(--primary-light, #b47fff); }
.parsed-preview { background: var(--bg-card, #12122a); border: 1px solid var(--border, #2a2a4a); border-radius: 10px; overflow: hidden; margin-top: 8px; }
.pp-head { display: grid; grid-template-columns: 1fr 1.5fr 2fr 1fr 1fr 1fr 1fr 2fr; padding: 6px 10px; font-size: 11px; font-weight: 600; color: var(--primary-light, #b47fff); background: var(--surface2, #1e1e3a); border-bottom: 1px solid var(--border, #2a2a4a); }
.pp-row { display: grid; grid-template-columns: 1fr 1.5fr 2fr 1fr 1fr 1fr 1fr 2fr; padding: 6px 10px; font-size: 12px; color: var(--text, #e0d8ff); border-bottom: 1px solid rgba(42,42,74,0.4); }
.pp-row:last-of-type { border-bottom: none; }
.pp-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-row .fee { color: var(--success-text); font-weight: 600; }
.pp-row .fee.accent { color: #eab308; }
.pp-actions { display: flex; gap: 8px; padding: 8px 10px; background: var(--surface2, #1e1e3a); }
.parsed-error { margin-top: 8px; padding: 8px 10px; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.3); border-radius: 8px; font-size: 12px; color: #f87171; }
.btn { padding: 8px 18px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 500; transition: all 0.15s; }
.btn-primary { background: var(--primary, #7b2fff); color: #fff; border: none; }
.btn-primary:hover { background: var(--primary-dark, #4a1a8a); }
.btn-ghost { background: transparent; border: 1px solid var(--border, #2a2a4a); color: var(--text, #e0d8ff); }
.btn-ghost:hover { border-color: var(--primary, #7b2fff); color: var(--primary-light, #b47fff); }
.btn-sm { padding: 5px 14px; font-size: 11px; }
.modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.6); z-index: 1000; display: flex; align-items: center; justify-content: center; }
.modal-box { background: var(--surface, #1a1a2e); border: 1px solid var(--border, #2a2a4a); border-radius: 16px; padding: 24px; width: 520px; max-width: 92vw; max-height: 88vh; overflow-y: auto; }
.modal-title { font-size: 16px; font-weight: 700; color: var(--primary-light, #b47fff); margin-bottom: 20px; }
.modal-form { display: flex; flex-direction: column; gap: 12px; }
.mf-row { display: flex; flex-direction: column; gap: 4px; }
.mf-row label { font-size: 12px; font-weight: 600; color: var(--primary-light, #b47fff); }
.mf-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text, #e0d8ff);
  font-size: 12px;
  font-weight: 600;
}
.mf-check input { width: 15px; height: 15px; accent-color: var(--primary, #7b2fff); }
.mf-split-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 10px;
  border: 1px solid rgba(123,47,255,0.22);
  border-radius: 8px;
  background: var(--bg-card, #12122a);
}
.mf-split-grid label { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.mf-split-grid span { font-size: 11px; font-weight: 600; color: var(--primary-light, #b47fff); }
.modal-actions { display: flex; gap: 10px; margin-top: 20px; }

/* 环形图 */
.donut-wrap {
  display: flex;
  align-items: center;
  gap: 16px;
  position: relative;
  justify-content: center;
}
.distribution-wrap {
  display: block;
}
.distribution-wrap .donut-center {
  display: none;
}
.distribution-list {
  width: 100%;
}
.donut-svg {
  width: 140px;
  height: 140px;
  transform: rotate(-90deg);
  flex-shrink: 0;
}
.donut-bg {
  fill: none;
  stroke: var(--surface2, #1e1e3a);
  stroke-width: 20;
}
.donut-seg {
  fill: none;
  stroke-linecap: butt;
  transition: stroke-dasharray 0.6s ease;
}
.donut-center {
  position: absolute;
  left: 70px;
  top: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
}
.donut-pct {
  font-size: 24px;
  font-weight: 800;
  color: var(--primary-light, #b47fff);
  line-height: 1;
}
.donut-label {
  font-size: 10px;
  color: var(--text-muted);
}
.donut-legend {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}
.legend-item {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) minmax(112px, auto);
  align-items: center;
  gap: 8px 10px;
  font-size: 12px;
  padding: 8px 0;
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
.legend-type {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  flex: 1;
  color: var(--text, #e0d8ff);
  min-width: 0;
}
.legend-type small {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
}
.legend-pct {
  color: var(--primary-light, #b47fff);
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
}
.legend-bar {
  grid-column: 1 / -1;
  height: 8px;
  border-radius: 999px;
  background: var(--surface2, #1e1e3a);
  overflow: hidden;
}
.legend-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
}
.legend-empty {
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
  padding: 10px 0;
}

/* 进度条 */
.progress-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.progress-bar-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}
.progress-bar {
  flex: 1;
  height: 12px;
  background: var(--surface2, #1e1e3a);
  border-radius: 6px;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--primary, #7b2fff), var(--success-text));
  border-radius: 6px;
  transition: width 0.4s ease;
}
.progress-label {
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
}
.stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.stat-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  background: var(--bg-card, #12122a);
  border-radius: 8px;
  border: 1px solid var(--border, #2a2a4a);
}
.stat-label {
  font-size: 10px;
  color: var(--text-muted);
}
.stat-val {
  font-size: 15px;
  font-weight: 700;
  color: var(--text, #e0d8ff);
}
.stat-val.goal { color: #eab308; }
.stat-val.accent { color: var(--success-text); }
.stat-val.done { color: var(--success-text); }

/* 紧凑一行统计 */
.summary-inline {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.inline-item em {
  font-style: normal;
  color: var(--text, #e0d8ff);
  font-weight: 600;
  margin-left: 4px;
}
.inline-item em.accent {
  color: var(--success-text);
}

/* 账号流水 */
.account-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 260px;
  overflow-y: auto;
  padding-right: 2px;
}
.account-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 7px 10px;
  padding: 8px 12px;
  background: var(--bg-card, #12122a);
  border-radius: 8px;
  border: 1px solid var(--border, #2a2a4a);
}
.account-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text, #e0d8ff);
}
.account-amount {
  font-size: 14px;
  font-weight: 700;
  color: var(--success-text);
  text-align: right;
}
.account-count {
  padding: 2px 7px;
  border: 1px solid rgba(34,197,94,0.24);
  border-radius: 999px;
  color: #22c55e;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
}
.account-compare {
  grid-column: 1 / -1;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.account-compare em {
  font-style: normal;
  font-size: 11px;
  line-height: 1;
  padding: 3px 7px;
  border-radius: 999px;
  color: var(--text-muted);
  background: rgba(255,255,255,0.04);
  white-space: nowrap;
}
.account-compare em.up {
  color: #22c55e;
  background: rgba(34,197,94,0.12);
}
.account-compare em.down {
  color: #f87171;
  background: rgba(248,113,113,0.12);
}
.account-compare em.flat {
  color: var(--text-muted);
}
.account-bar {
  grid-column: 1 / -1;
  height: 6px;
  border-radius: 999px;
  background: var(--surface2, #1e1e3a);
  overflow: hidden;
}
.account-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--primary, #7b2fff), var(--success-text));
}
.account-empty {
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
  padding: 20px 0;
}

/* 平台标签 */
.platform-tag {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--accent-soft);
  color: var(--primary-light, #b47fff);
  font-size: 12px;
  font-weight: 600;
}

/* 项目类型标签 */
.type-tag {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.type-yijia { background: rgba(156, 39, 176, 0.2); color: #ce93d8; }
.type-non-one-price { background: rgba(20, 184, 166, 0.18); color: #5eead4; }
.type-liuliang { background: rgba(33, 150, 243, 0.2); color: #64b5f6; }
.type-duan { background: rgba(76, 175, 80, 0.2); color: #81c784; }
.type-xingguang { background: rgba(255, 152, 0, 0.2); color: #ffb74d; }
.type-neibu { background: rgba(139, 195, 74, 0.2); color: #aed581; }
.type-sucai { background: rgba(233, 30, 99, 0.2); color: #f48fb1; }
.type-default { background: rgba(158, 158, 158, 0.2); color: #bdbdbd; }

/* 表格操作 */
.table-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border, #2a2a4a);
}
</style>

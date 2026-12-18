<template>
  <view class="create-page" :style="createPageStyle">
    <view class="create-custom-nav" :style="createCustomNavStyle">
      <view class="create-custom-nav__row">
        <button class="create-custom-nav__back" aria-label="返回" @tap="handleCreateNavBack">‹</button>
        <text class="create-custom-nav__title">{{ createNavTitle }}</text>
        <button
          v-if="isTextNotePreview"
          class="create-custom-nav__edit"
          @tap="returnToTextNoteCompose"
        >
          编辑
        </button>
        <view v-else class="create-custom-nav__spacer" />
      </view>
    </view>
    <view
      v-if="textNoteLayoutPhase !== null"
      class="text-note-layout-overlay"
      data-testid="text-note-layout-overlay"
    >
      <view class="text-note-layout-card">
        <view class="text-note-layout-skeleton">
          <view class="text-note-layout-skeleton__line text-note-layout-skeleton__line--short" />
          <view class="text-note-layout-skeleton__line" />
          <view class="text-note-layout-skeleton__line" />
          <view class="text-note-layout-skeleton__line text-note-layout-skeleton__line--medium" />
        </view>
        <view class="text-note-layout-spinner" />
        <text class="text-note-layout-title">{{ TEXT_NOTE_LAYOUT_PHASES[textNoteLayoutPhase] }}</text>
        <text class="text-note-layout-desc">只调整排版，不改动你的文字</text>
      </view>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <scroll-view scroll-y enhanced :bounces="false" :show-scrollbar="false" style="height: calc(100vh - var(--create-nav-total-height, 116px))">
    <!-- #endif -->
    <view v-if="!userStore.isLoggedIn" class="guard-state">
      <text class="guard-title">请先登录</text>
      <text class="guard-desc">登录后才能发布内容</text>
      <button class="btn-primary-plain" size="mini" @tap="goLogin">去登录</button>
    </view>

    <view v-else-if="!communityStore.currentCommunityId" class="guard-state">
      <text class="guard-title">还没有加入社区</text>
      <text class="guard-desc">加入社区后才能发布</text>
      <button class="btn-primary-plain" size="mini" @tap="goOnboarding">去加入</button>
    </view>

    <view v-else-if="!isMember" class="guard-state">
      <text class="guard-title">你还不是“{{ communityStore.currentCommunity?.name }}”的成员</text>
      <text class="guard-desc">{{ memberStatus === 'pending' ? '你的加入申请正在审批中，请耐心等待' : '加入社区后才能发布' }}</text>
      <button
        v-if="memberStatus !== 'pending'"
        class="btn-primary-plain"
        size="mini"
        :disabled="joining"
        @tap="handleJoin"
      >
        {{ joining ? '加入中...' : '加入社区' }}
      </button>
    </view>

    <template v-else>
      <view v-if="collaborationTemplatesError" class="guard-state">
        <text class="guard-title">协作类型加载失败</text>
        <text class="guard-desc">{{ collaborationTemplatesError }}</text>
        <button class="btn-primary-plain" size="mini" @tap="retryCollaborationTemplates">重新加载</button>
      </view>

      <view v-else-if="!activeSectionsReady" class="guard-state">
        <text class="guard-desc">加载协作类型中...</text>
      </view>

      <view v-else-if="!selectedSection" class="section-picker">
        <text class="title">选择板块</text>
        <view
          v-for="section in activeSections"
          :key="section._id"
          class="section-option"
          :data-testid="`create-section-${section._id}`"
          @tap="selectSection(section)"
        >
          <text class="section-name">{{ section.name }}</text>
          <text class="arrow">→</text>
        </view>
        <view v-if="activeSectionsReady && activeSections.length === 0" class="empty-hint">
          <text class="guard-desc">{{ collaborationOnly ? '暂时没有可发起的协作类型' : '该社区还没有可发布的板块' }}</text>
        </view>
      </view>

      <view
        v-else
        class="form"
        :class="{
          'form--figma': isFigmaCreateMode,
          'form--image-note': isImageNoteCreateMode,
          'form--text-note': isTextNoteCreateMode,
        }"
      >
        <view v-if="!isFigmaCreateMode" class="form-header">
          <text class="section-tag" @tap="handleFormBack">← {{ selectedSection.name }}</text>
          <text v-if="isActivityInviteMode" class="invite-mode-tag">从攻略发起召集</text>
        </view>

        <template v-if="isTextNoteCreateMode">
          <view v-if="textNoteStep === 'compose'" class="text-note-compose">
            <view class="figma-guide-main-card text-note-editor-card">
              <WidgetEditor v-if="textNoteTitleWidget" :widget="textNoteTitleWidget" variant="figma" embedded hide-label guide-role="title" placeholder="添加标题" :allow-rich-note-images="false" v-model="formData[textNoteTitleWidget.widgetId]" />
              <WidgetEditor v-if="textNoteBodyWidget" :widget="textNoteBodyWidget" variant="figma" embedded hide-label guide-role="body" placeholder="添加正文内容" :allow-rich-note-images="false" v-model="formData[textNoteBodyWidget.widgetId]" />
            </view>
            <view class="text-note-compose-actions">
              <button v-if="!isEditMode" class="draft-btn" @tap="saveDraft">存草稿</button>
              <button class="btn-primary" data-testid="text-note-next" @tap="openTextNoteCover">下一步</button>
            </view>
          </view>
          <view v-else class="text-note-preview-step">
            <view v-if="textNoteDeck" class="text-note-preview">
              <TextNoteDeck
                :deck="textNoteDeck"
                :current-page="textNoteCurrentPage"
                @page-change="handleTextNotePageChange"
              />
            </view>
            <scroll-view class="text-note-theme-scroll" scroll-x :show-scrollbar="false">
              <view class="text-note-theme-list">
                <view v-for="theme in TEXT_NOTE_THEMES" :key="theme" class="text-note-theme-option" :class="{ 'text-note-theme-option--active': textNoteTheme === theme }" @tap="selectTextNoteTheme(theme)">
                  <TextNoteCover :title="textNoteContent.title" :body="textNoteContent.body" :theme="theme" compact />
                  <text class="text-note-theme-label">{{ getTextNoteThemePresentation(theme).kicker }}</text>
                </view>
              </view>
            </scroll-view>
            <view class="figma-image-note-tools text-note-publish-tools">
              <WidgetEditor v-if="textNoteTopicWidget" :widget="textNoteTopicWidget" variant="image-note-tool" embedded hide-label :allow-rich-note-images="false" v-model="formData[textNoteTopicWidget.widgetId]" />
              <WidgetEditor v-if="textNoteLocationWidget" :widget="textNoteLocationWidget" variant="image-note-tool" embedded hide-label :allow-rich-note-images="false" v-model="formData[textNoteLocationWidget.widgetId]" />
            </view>
            <view class="text-note-cover-actions">
              <text class="text-note-layout-choice">选择喜欢的排版</text>
              <button
                class="btn-primary"
                data-testid="text-note-preview-action"
                :disabled="submitting"
                @tap="handleTextNotePreviewAction"
              >
                {{ submitting ? (isEditMode ? '保存中...' : '发布中...') : (textNoteStep === 'cover' ? '下一步' : (isEditMode ? '保存' : '发布')) }}
              </button>
            </view>
          </view>
        </template>

        <!-- 未配置控件的板块：提示并禁用发布，避免空帖 -->
        <view
          v-else-if="editableWidgets.length === 0 && attendanceWidgets.length === 0"
          class="empty-widgets-hint"
        >
          <text class="empty-widgets-title">{{ adminNoticeWidgets.length > 0 ? '该板块由管理员维护' : '该板块尚未配置内容模板' }}</text>
          <text class="empty-widgets-desc">
            {{ adminNoticeWidgets.length > 0 ? '这里展示的是固定公告内容，成员无需发布帖子。' : '请联系社区管理员在"控件"里添加需要填写的字段后再来发布。' }}
          </text>
        </view>

        <template v-else>
          <view class="figma-form-list">
            <template v-for="block in createFormBlocks" :key="block.key">
              <view v-if="block.type === 'activityMain'" class="figma-activity-main-card">
                <WidgetEditor
                  :widget="block.titleWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="title"
                  placeholder="添加活动名称"
                  :allow-rich-note-images="allowImagesForWidget(block.titleWidget)"
                  v-model="formData[block.titleWidget.widgetId]"
                />
                <WidgetEditor
                  :widget="block.bodyWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="body"
                  placeholder="添加活动详情"
                  :allow-rich-note-images="allowImagesForWidget(block.bodyWidget)"
                  v-model="formData[block.bodyWidget.widgetId]"
                />
              </view>

              <view v-else-if="block.type === 'imageNoteMain'" class="figma-image-note-main-card">
                <WidgetEditor
                  v-if="block.imageWidget"
                  :widget="block.imageWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="cover"
                  :allow-rich-note-images="false"
                  v-model="formData[block.imageWidget.widgetId]"
                />
                <WidgetEditor
                  v-if="block.titleWidget"
                  :widget="block.titleWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="title"
                  placeholder="添加主题"
                  :allow-rich-note-images="false"
                  v-model="formData[block.titleWidget.widgetId]"
                />
                <WidgetEditor
                  v-if="block.bodyWidget"
                  :widget="block.bodyWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="body"
                  placeholder="添加正文"
                  :allow-rich-note-images="false"
                  v-model="formData[block.bodyWidget.widgetId]"
                />
              </view>

              <view v-else-if="block.type === 'imageNoteTools'" class="figma-image-note-tools">
                <WidgetEditor
                  v-if="block.topicWidget"
                  :widget="block.topicWidget"
                  variant="image-note-tool"
                  embedded
                  hide-label
                  :allow-rich-note-images="false"
                  v-model="formData[block.topicWidget.widgetId]"
                />
                <WidgetEditor
                  v-if="block.locationWidget"
                  :widget="block.locationWidget"
                  variant="image-note-tool"
                  embedded
                  hide-label
                  :allow-rich-note-images="false"
                  v-model="formData[block.locationWidget.widgetId]"
                />
              </view>

              <view v-else-if="block.type === 'guideMain'" class="figma-guide-main-card">
                <WidgetEditor
                  v-if="block.imageWidget"
                  :widget="block.imageWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="cover"
                  :allow-rich-note-images="allowImagesForWidget(block.imageWidget)"
                  v-model="formData[block.imageWidget.widgetId]"
                />
                <WidgetEditor
                  v-if="block.titleWidget"
                  :widget="block.titleWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="title"
                  placeholder="添加主题"
                  :allow-rich-note-images="allowImagesForWidget(block.titleWidget)"
                  v-model="formData[block.titleWidget.widgetId]"
                />
                <WidgetEditor
                  v-if="block.bodyWidget"
                  :widget="block.bodyWidget"
                  variant="figma"
                  embedded
                  hide-label
                  guide-role="body"
                  placeholder="添加正文内容"
                  :allow-rich-note-images="allowImagesForWidget(block.bodyWidget)"
                  v-model="formData[block.bodyWidget.widgetId]"
                />
              </view>

              <view v-else-if="block.type === 'routeStats'" class="figma-route-stats-card">
                <WidgetEditor
                  v-for="widget in block.widgets"
                  :key="widget.widgetId"
                  :widget="widget"
                  variant="figma"
                  embedded
                  :allow-rich-note-images="allowImagesForWidget(widget)"
                  v-model="formData[widget.widgetId]"
                />
              </view>

              <VideoPublishEditor
                v-else-if="archiveFormat === 'video' && block.widget.type === 'video_group'"
                :key="archiveVideoIntentGeneration"
                :community-id="communityStore.currentCommunityId"
                :model-value="formData[block.widget.widgetId]"
                :initial-file="archiveInitialMedia"
                :initial-state="archiveVideoIntentState"
                :initial-generation="archiveVideoIntentGeneration"
                @update:model-value="formData[block.widget.widgetId] = $event"
                @upload-state="videoUploading = $event"
                @navigation-blocked="videoNavigationBlocked = $event"
                @readiness="videoPublishReady = $event.ready"
                @initial-state="handleVideoInitialState"
                @selected-file="handleVideoSelectedFile"
              />
              <AudioPublishEditor
                v-else-if="archiveFormat === 'audio' && block.widget.type === 'audio_group'"
                :key="`audio-${communityStore.currentCommunityId}`"
                :ref="setAudioEditorRef"
                :community-id="communityStore.currentCommunityId"
                :post-title="formData.archive_audio_title"
                :model-value="formData[block.widget.widgetId]"
                :initial-files="archiveInitialAudioFiles"
                :initial-generation="archiveAudioIntentGeneration"
                @update:model-value="formData[block.widget.widgetId] = $event"
                @upload-state="audioUploading = $event"
                @navigation-blocked="audioNavigationBlocked = $event"
                @readiness="audioPublishReady = $event.ready"
                @initial-consumed="handleAudioInitialConsumed"
              />
              <WidgetEditor
                v-else
                :widget="block.widget"
                variant="figma"
                :allow-rich-note-images="allowImagesForWidget(block.widget)"
                v-model="formData[block.widget.widgetId]"
              />
            </template>
          </view>

          <view v-for="widget in attendanceWidgets" :key="widget.widgetId" class="attendance-hint">
            <text v-if="resolveAttendanceWidgetLabel(widget)" class="attendance-label">{{ resolveAttendanceWidgetLabel(widget) }}</text>
            <text class="attendance-desc">发布后成员可点击参与，人数和头像会自动统计。</text>
          </view>

          <view class="submit-dock">
            <button v-if="!isEditMode && archiveFormat !== 'audio'" class="draft-btn" @tap="saveDraft">
              <image
                class="draft-icon"
                src="/static/publish-icons/save-draft.svg"
                mode="aspectFit"
              />
              <text>存草稿</text>
            </button>
            <button class="btn-primary" data-testid="create-submit" :disabled="submitting || !videoPublishReady || !audioPublishReady" @tap="handleSubmit">
              {{ submitting ? (isEditMode ? '保存中...' : '发布中...') : (isEditMode ? '保存' : (isActivityInviteMode ? '发布邀约' : '发布')) }}
            </button>
          </view>
        </template>
      </view>
    </template>
    <!-- #ifdef MP-WEIXIN -->
    </scroll-view>
    <!-- #endif -->
    <AppTabBar v-if="!selectedSection" current="create" @media-selected="handleInlineMediaIntent" />
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { onBackPress, onLoad, onShow } from '@dcloudio/uni-app'
import { useCommunityStore } from '../../store/community'
import { useUserStore } from '../../store/user'
import { collaborationTemplateApi, memberApi, postApi, sectionApi, type ArchivePostCreateParams } from '../../api/cloud'
import { uploadCloudFile } from '../../api/storage'
import AppTabBar from '../../components/AppTabBar.vue'
import WidgetEditor from '../../components/widgets/WidgetEditor.vue'
import VideoPublishEditor from '../../components/widgets/VideoPublishEditor.vue'
import AudioPublishEditor from '../../components/widgets/AudioPublishEditor.vue'
import TextNoteCover from '../../components/TextNoteCover.vue'
import TextNoteDeck from '../../components/TextNoteDeck.vue'
import {
  CREATE_SECTION_INTENT_KEY,
  CREATE_SECTION_INTENT_TTL_MS,
  hideNativeTabBar,
} from '../../utils/app-tabbar'
import { resolveAttendanceWidgetLabel } from '../../utils/widget-form'
import { resolveActivityAnnouncementMain } from '../../utils/create-form-layout'
import { buildImageNoteCreateBlocks } from '../../utils/image-note-create'
import { computeCreateNavMetrics, resolveCreateNavTitle } from '../../utils/create-nav'
import { isImageNoteSectionContract } from '../../utils/image-note'
import { isRichNoteEmpty, uploadRichNoteImages } from '../../utils/rich-note'
import { openOnboardingPreservingStack } from '../../utils/onboarding-nav'
import { ensureHierarchyStack, navigateBackOrHome, normalizeRouteUrl, openHierarchyParent } from '../../utils/hierarchy-nav'
import {
  createTextNoteDeck,
  extractTextNoteContent,
  extractTextNoteFullBody,
  getTextNoteBodyValue,
  getTextNoteThemePresentation,
  TEXT_NOTE_THEMES,
  type TextNoteDeck as TextNoteDeckData,
  type TextNoteTheme,
} from '../../utils/text-note'
import { asCollaborationSection, isCollaborationSection } from '../../utils/collaboration-template'
import {
  consumeArchiveMediaIntent,
  createDraftStorageKey,
  deferArchiveMediaIntent,
  discardArchiveMediaIntent,
  peekArchiveMediaIntent,
  type ArchiveMediaIntentFile,
} from '../../utils/archive-media-intent'
import { reduceArchiveVideoRetention, shouldBlockVideoNavigation, transitionArchiveMediaEditorState, type ArchiveMediaEditorState, type ArchiveVideoIntentState, type ArchiveVideoRetentionState, type PublishMediaType } from '../../utils/video-publish'
import {
  requireAudioPublishEditorSubmissionHandle,
  shouldBlockAudioPageNavigation,
  shouldCleanupPendingAudioAfterSubmit,
  type AudioPublishEditorSubmissionHandle,
} from '../../utils/audio-publish'

const communityStore = useCommunityStore()
const userStore = useUserStore()
const selectedSection = ref<any>(null)
const formData = reactive<Record<string, any>>({})
const editPostId = ref('')
const editPostSnapshot = ref<any>(null)
const submitting = ref(false)
const joining = ref(false)
const HOME_REFRESH_AFTER_POST_KEY = 'home_refresh_after_post'
const ACTIVITY_INVITE_CREATE_INTENT_KEY = 'activity_invite_create_intent_v1'
const ACTIVITY_INVITE_INTENT_TTL_MS = 30 * 60 * 1000
const ACTIVITY_INVITE_WIDGET_IDS = {
  title: 'activity_invite_title',
  location: 'activity_invite_location',
  note: 'activity_invite_note',
} as const
const GUIDE_CREATE_NAME_HINTS = ['亲子出游', '周末遛娃', '村游攻略', '路线攻略', '出游攻略']
const CREATE_SECTION_EVENT = 'happyhome:create-section-intent'
const isActivityInviteMode = ref(false)
const activityInviteSourcePostId = ref('')
const activityInviteLoading = ref(false)
const createReturnTo = ref('')
const textNoteStep = ref<'compose' | 'cover' | 'body'>('compose')
const textNoteTheme = ref<TextNoteTheme>('paper')
const textNoteDeck = ref<TextNoteDeckData | null>(null)
const textNoteCurrentPage = ref(1)
const textNoteLayoutPhase = ref<number | null>(null)
const TEXT_NOTE_LAYOUT_PHASES = ['正在识别段落结构', '正在为正文分页', '正在套用社区主题'] as const
let textNoteLayoutGeneration = 0
const archiveFormat = ref<'image_text' | 'text' | 'video' | 'audio' | ''>('')
const pendingArchiveAudioIntentToken = ref('')
const archiveInitialAudioFiles = ref<ArchiveMediaIntentFile[]>([])
const archiveAudioIntentGeneration = ref(0)
const archiveInitialMedia = ref<ArchiveMediaIntentFile | null>(null)
const archiveVideoIntentState = ref<ArchiveVideoIntentState>('idle')
const archiveVideoIntentGeneration = ref(0)
const videoUploading = ref(false)
const videoNavigationBlocked = ref(false)
const videoPublishReady = ref(true)
const audioUploading = ref(false)
const audioNavigationBlocked = ref(false)
const audioPublishReady = ref(true)
const audioSubmissionInFlight = ref(false)
const audioEditorRef = ref<AudioPublishEditorSubmissionHandle | null>(null)
const initialCreateNavMetrics = computeCreateNavMetrics({ isH5: typeof window !== 'undefined' && typeof document !== 'undefined' })
const createStatusBarHeight = ref(initialCreateNavMetrics.statusBarHeight)
const createNavRowHeight = ref(initialCreateNavMetrics.navRowHeight)
const createPageStyle = computed(() => (
  `--create-nav-total-height: ${createStatusBarHeight.value + createNavRowHeight.value}px;`
))
const createCustomNavStyle = computed(() => (
  `padding-top: ${createStatusBarHeight.value}px; --create-nav-row-height: ${createNavRowHeight.value}px;`
))
const archiveObjectUrls = new Set<string>()
const collaborationOnly = ref(false)
const collaborationTemplatesError = ref('')
const initialLoadPending = ref(true)

function setAudioEditorRef(instance: unknown) {
  if (!instance) {
    audioEditorRef.value = null
    return
  }
  try {
    audioEditorRef.value = requireAudioPublishEditorSubmissionHandle(instance)
  } catch {
    audioEditorRef.value = null
  }
}

function isAudioPageNavigationBlocked(): boolean {
  return shouldBlockAudioPageNavigation({
    editorBlocked: audioNavigationBlocked.value,
    submissionInFlight: audioSubmissionInFlight.value,
  })
}
let collaborationTemplatesLoad: Promise<void> | null = null
const isEditMode = computed(() => !!editPostId.value)
const currentMembership = computed(() =>
  communityStore.getMembershipStatus(communityStore.currentCommunityId)
)
const isMember = computed(() =>
  communityStore.myCommunities.some(
    (community: any) => community?._id === communityStore.currentCommunityId && community?.status === 'active',
  ) || !!currentMembership.value?.isMember
)
const memberStatus = computed(() => isMember.value ? 'active' : currentMembership.value?.status ?? null)

// 只允许在 active 板块发帖。dormant / archived 板块既无法发帖也无处展示（首页已过滤）。
const activeSections = computed(() =>
  collaborationOnly.value
    ? communityStore.collaborationTemplates.map((template) =>
        asCollaborationSection(template, communityStore.currentCommunityId)
      )
    : (communityStore.currentSections ?? []).filter((section: any) =>
        (section?.status ?? 'active') === 'active' && (!collaborationOnly.value || section?.type === 'realtime')
      )
)
const activeSectionsReady = computed(() => !collaborationOnly.value || communityStore.collaborationTemplatesReady)

const editableWidgets = computed(() =>
  (selectedSection.value?.widgets || []).filter((widget: any) => !['attendance', 'admin_notice', 'activity_invite'].includes(widget.type))
)

const attendanceWidgets = computed(() =>
  (selectedSection.value?.widgets || []).filter((widget: any) => widget.type === 'attendance')
)

const adminNoticeWidgets = computed(() =>
  (selectedSection.value?.widgets || []).filter((widget: any) => widget.type === 'admin_notice')
)

const isFigmaCreateMode = computed(() => !!selectedSection.value)
const isTextNoteCreateMode = computed(() => {
  const section = selectedSection.value
  return !!section && section.displayTemplate === 'text_note'
})
const textNoteTitleWidget = computed(() =>
  editableWidgets.value.find((widget: any) => String(widget?.widgetId || '') === 'text_title') || null
)
const textNoteBodyWidget = computed(() =>
  editableWidgets.value.find((widget: any) => String(widget?.widgetId || '') === 'text_body') || null
)
const textNoteTopicWidget = computed(() =>
  editableWidgets.value.find((widget: any) => String(widget?.fieldKey || '') === 'topics') || null
)
const textNoteLocationWidget = computed(() =>
  editableWidgets.value.find((widget: any) => String(widget?.fieldKey || '') === 'location') || null
)
const textNoteContent = computed(() => extractTextNoteContent(formData))
const textNoteFullBody = computed(() => extractTextNoteFullBody(getTextNoteBodyValue(formData)))
const isTextNotePreview = computed(() => isTextNoteCreateMode.value && textNoteStep.value !== 'compose')
const isGuideCreateMode = computed(() => {
  const section = selectedSection.value
  if (!section) return false
  if (section.displayTemplate === 'guide_note') return true
  const name = String(section.name || '').replace(/\s/g, '')
  return GUIDE_CREATE_NAME_HINTS.some((hint) => name.includes(hint))
})
const isImageNoteCreateMode = computed(() => isImageNoteSectionContract(selectedSection.value))
function allowImagesForWidget(widget: any) {
  if (isTextNoteCreateMode.value) return false
  if (isGuideCreateMode.value) return false
  if (isGuideCreateMode.value || isImageNoteCreateMode.value) return false
  if (isActivityInviteMode.value && String(widget?.widgetId || '') === ACTIVITY_INVITE_WIDGET_IDS.note) return false
  return true
}

const createFormBlocks = computed(() => {
  const blocks: any[] = []
  const widgets = editableWidgets.value
  if (isImageNoteCreateMode.value) {
    return buildImageNoteCreateBlocks(selectedSection.value, widgets)
  }
  const activityMain = selectedSection.value
    ? resolveActivityAnnouncementMain(selectedSection.value, widgets)
    : null
  if (activityMain) {
    blocks.push({
      type: 'activityMain',
      key: 'activity-main',
      titleWidget: activityMain.titleWidget,
      bodyWidget: activityMain.bodyWidget,
    })
    for (const widget of activityMain.remainingWidgets) {
      blocks.push({ type: 'widget', key: String(widget.widgetId), widget })
    }
    return blocks
  }

  const guideMain = getGuideMainWidgets(widgets)
  if (isGuideCreateMode.value && guideMain && (guideMain.imageWidget || guideMain.titleWidget || guideMain.bodyWidget)) {
    const usedWidgetIds = new Set<string>()
    ;[guideMain.imageWidget, guideMain.titleWidget, guideMain.bodyWidget].forEach((widget) => {
      if (widget?.widgetId) usedWidgetIds.add(String(widget.widgetId))
    })
    blocks.push(Object.assign({ type: 'guideMain', key: 'guide-main' }, guideMain))

    const locationWidgets = widgets.filter((widget: any) => isGuideLocationWidget(widget))
    const trackWidgets = widgets.filter((widget: any) => isGuideTrackWidget(widget))
    const routeStats = widgets.filter((widget: any) => isGuideRouteStatWidget(widget))

    for (const widget of locationWidgets) {
      if (usedWidgetIds.has(String(widget.widgetId))) continue
      usedWidgetIds.add(String(widget.widgetId))
      blocks.push({ type: 'widget', key: String(widget.widgetId), widget })
    }
    for (const widget of trackWidgets) {
      if (usedWidgetIds.has(String(widget.widgetId))) continue
      usedWidgetIds.add(String(widget.widgetId))
      blocks.push({ type: 'widget', key: String(widget.widgetId), widget })
    }
    const statWidgets = routeStats.filter((widget: any) => {
      if (usedWidgetIds.has(String(widget.widgetId))) return false
      usedWidgetIds.add(String(widget.widgetId))
      return true
    })
    if (statWidgets.length > 0) {
      blocks.push({ type: 'routeStats', key: `route-${statWidgets.map((item: any) => item.widgetId).join('-')}`, widgets: statWidgets })
    }
    for (const widget of widgets) {
      if (usedWidgetIds.has(String(widget.widgetId))) continue
      blocks.push({ type: 'widget', key: String(widget.widgetId), widget })
    }
    return blocks
  }

  const routeStats: any[] = []
  for (const widget of widgets) {
    if (guideMain && isGuideMainWidget(widget, guideMain)) continue
    if (isGuideRouteStatWidget(widget)) {
      routeStats.push(widget)
      continue
    }
    if (routeStats.length > 0) {
      blocks.push({ type: 'routeStats', key: `route-${routeStats.map((item) => item.widgetId).join('-')}`, widgets: routeStats.splice(0) })
    }
    blocks.push({ type: 'widget', key: String(widget.widgetId), widget })
  }
  if (routeStats.length > 0) {
    blocks.push({ type: 'routeStats', key: `route-${routeStats.map((item) => item.widgetId).join('-')}`, widgets: routeStats.splice(0) })
  }
  return blocks
})

onLoad(async (options: any) => {
  updateCreateNavMetrics()
  if (ensureHierarchyStack('/pages/create/index', options || {}, options?.returnTo)) return
  hideNativeTabBar()
  collaborationOnly.value = String(options?.mode || '') === 'collaboration'
  try {
    if (await loadPostForEdit(String(options?.editPostId || ''))) return
    const requestedArchiveFormat = String(options?.archiveFormat || '')
    if (requestedArchiveFormat === 'image_text' || requestedArchiveFormat === 'text' || requestedArchiveFormat === 'video' || requestedArchiveFormat === 'audio') {
      // Resolve the product-level publishing route before the first await. Otherwise
      // membership refresh can commit the legacy section picker for one frame.
      enterArchiveEditor(requestedArchiveFormat, options?.returnTo)
      if (requestedArchiveFormat === 'audio') {
        deferArchiveAudioIntent(options?.mediaIntent)
        consumeDeferredArchiveAudioIntent()
      } else {
        applyArchiveMediaIntent(options?.mediaIntent)
      }
    }
    await Promise.all([
      ensureSectionsLoaded(),
      collaborationOnly.value ? ensureCollaborationTemplatesLoaded() : Promise.resolve(),
    ])
    if (requestedArchiveFormat === 'image_text' || requestedArchiveFormat === 'text' || requestedArchiveFormat === 'video' || requestedArchiveFormat === 'audio') {
      return
    }
    await consumeCreateSectionIntent(options)
    await consumeActivityInviteIntent(options)
  } finally {
    initialLoadPending.value = false
  }
})

function buildArchiveEditorSection(format: 'image_text' | 'text' | 'video' | 'audio') {
  const common = { _id: `archive-${format}`, communityId: communityStore.currentCommunityId, name: format === 'text' ? '写文字' : (format === 'video' ? '发视频' : (format === 'audio' ? '发音频' : '发图文')), type: 'evergreen', status: 'active' }
  if (format === 'text') return Object.assign({}, common, {
    displayTemplate: 'text_note',
    widgets: [
      { widgetId: 'text_title', fieldKey: 'title', type: 'short_text', label: '标题', required: true, order: 0, showInList: true },
      { widgetId: 'text_body', fieldKey: 'body', type: 'rich_note', label: '正文', required: true, order: 1, showInList: false },
      { widgetId: 'archive_text_topics', fieldKey: 'topics', type: 'topic', label: '添加话题', required: false, order: 2, showInList: false },
      { widgetId: 'archive_text_location', fieldKey: 'location', type: 'location', label: '设置地点', required: false, order: 3, showInList: false },
    ],
  })
  if (format === 'audio') return Object.assign({}, common, {
    displayTemplate: 'audio_note',
    widgets: [
      { widgetId: 'archive_audio_audios', fieldKey: 'audios', type: 'audio_group', label: '音轨', required: true, order: 0, showInList: false },
      { widgetId: 'archive_audio_title', fieldKey: 'title', type: 'short_text', label: '帖子标题', required: true, order: 1, showInList: true },
    ],
  })
  if (format === 'video') return Object.assign({}, common, {
    displayTemplate: 'video_note',
    widgets: [
      { widgetId: 'archive_video_videos', fieldKey: 'videos', type: 'video_group', label: '视频', required: true, order: 0, showInList: false },
      { widgetId: 'archive_video_title', fieldKey: 'title', type: 'short_text', label: '标题', required: true, order: 1, showInList: true },
      { widgetId: 'archive_video_body', fieldKey: 'body', type: 'rich_note', label: '正文', required: false, order: 2, showInList: false },
      { widgetId: 'archive_video_topics', fieldKey: 'topics', type: 'topic', label: '添加话题', required: false, order: 3, showInList: false },
      { widgetId: 'archive_video_location', fieldKey: 'location', type: 'location', label: '添加地点', required: false, order: 4, showInList: false },
    ],
  })
  return Object.assign({}, common, {
    displayTemplate: 'image_note',
    widgets: [
      { widgetId: 'image_note_images', fieldKey: 'images', type: 'image_group', label: '图片', required: true, order: 0, showInList: false },
      { widgetId: 'image_note_title', fieldKey: 'title', type: 'short_text', label: '标题', required: true, order: 1, showInList: true },
      { widgetId: 'image_note_body', fieldKey: 'body', type: 'rich_note', label: '正文', required: false, order: 2, showInList: false },
      { widgetId: 'image_note_topics', fieldKey: 'topics', type: 'topic', label: '添加话题', required: false, order: 3, showInList: false },
      { widgetId: 'image_note_location', fieldKey: 'location', type: 'location', label: '添加地点', required: false, order: 4, showInList: false },
    ],
  })
}

function enterArchiveEditor(format: 'image_text' | 'text' | 'video' | 'audio', returnTo?: string, preserveForm = false) {
  archiveFormat.value = format
  if (!preserveForm) {
    archiveInitialMedia.value = null
    archiveVideoIntentState.value = 'idle'
    archiveInitialAudioFiles.value = []
  }
  videoUploading.value = false
  videoNavigationBlocked.value = false
  videoPublishReady.value = format !== 'video'
  audioUploading.value = false
  audioNavigationBlocked.value = false
  audioPublishReady.value = format !== 'audio'
  collaborationOnly.value = false
  selectSection(buildArchiveEditorSection(format), { returnTo: String(returnTo || ''), preserveForm })
}

function archiveMediaSource(file: ArchiveMediaIntentFile): string | Blob {
  if (typeof file.source === 'string') return file.source
  const url = URL.createObjectURL(file.source)
  archiveObjectUrls.add(url)
  return url
}

function releaseArchiveObjectUrls() {
  archiveObjectUrls.forEach((url) => URL.revokeObjectURL(url))
  archiveObjectUrls.clear()
}

function applyArchiveMediaIntent(token: unknown) {
  const intent = consumeArchiveMediaIntent(token)
  if (!intent) return
  if (intent.mediaType === 'video' && archiveFormat.value === 'video') {
    const file = intent.files[0] || null
    if (file) handleVideoSelectedFile(file, archiveVideoIntentGeneration.value + 1)
    formData.archive_video_videos = []
    return
  }
  if (intent.mediaType === 'image' && archiveFormat.value === 'image_text') {
    releaseArchiveObjectUrls()
    formData.image_note_images = intent.files.map(archiveMediaSource)
  }
}

function deferArchiveAudioIntent(token: unknown): boolean {
  const intent = deferArchiveMediaIntent(token, 'audio')
  if (!intent) {
    discardArchiveMediaIntent(token)
    return false
  }
  if (pendingArchiveAudioIntentToken.value && pendingArchiveAudioIntentToken.value !== intent.token) {
    discardArchiveMediaIntent(pendingArchiveAudioIntentToken.value)
  }
  pendingArchiveAudioIntentToken.value = intent.token
  return true
}

function consumeDeferredArchiveAudioIntent(): boolean {
  const token = pendingArchiveAudioIntentToken.value
  if (!token) return false
  pendingArchiveAudioIntentToken.value = ''
  const intent = consumeArchiveMediaIntent(token)
  if (!intent || intent.mediaType !== 'audio') return false
  archiveAudioIntentGeneration.value += 1
  archiveInitialAudioFiles.value = intent.files.slice()
  return true
}

function handleAudioInitialConsumed(generation: number) {
  if (Number(generation) !== archiveAudioIntentGeneration.value) return
  archiveInitialAudioFiles.value = []
}

function hasArchiveMedia(format: PublishMediaType | null): boolean {
  if (format === 'image') return Array.isArray(formData.image_note_images) && formData.image_note_images.length > 0
  if (format === 'video') {
    return (Array.isArray(formData.archive_video_videos) && formData.archive_video_videos.length > 0) || Boolean(archiveInitialMedia.value)
  }
  if (format === 'audio') {
    return (Array.isArray(formData.archive_audio_audios) && formData.archive_audio_audios.length > 0) || archiveInitialAudioFiles.value.length > 0
  }
  return false
}

function currentPublishMediaType(): PublishMediaType | null {
  if (archiveFormat.value === 'image_text') return 'image'
  if (archiveFormat.value === 'video') return 'video'
  if (archiveFormat.value === 'audio') return 'audio'
  return null
}

function confirmMediaFormatSwitch(): Promise<boolean> {
  return new Promise((resolve) => {
    uni.showModal({
      title: '切换发布格式',
      content: '切换后将清空当前素材，是否继续？',
      success: (result: any) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    })
  })
}

function clearArchiveMediaState() {
  releaseArchiveObjectUrls()
  Object.keys(formData).forEach((key) => delete formData[key])
  archiveInitialMedia.value = null
  archiveInitialAudioFiles.value = []
  archiveVideoIntentState.value = 'idle'
  videoUploading.value = false
  videoNavigationBlocked.value = false
  videoPublishReady.value = true
}

function currentVideoRetention(): ArchiveVideoRetentionState {
  return {
    file: archiveInitialMedia.value,
    generation: archiveVideoIntentGeneration.value,
    status: archiveVideoIntentState.value,
  }
}

function applyVideoRetention(state: ArchiveVideoRetentionState) {
  archiveInitialMedia.value = state.file as ArchiveMediaIntentFile | null
  archiveVideoIntentGeneration.value = state.generation
  archiveVideoIntentState.value = state.status
}

function handleVideoSelectedFile(file: ArchiveMediaIntentFile, generation: number) {
  applyVideoRetention(reduceArchiveVideoRetention(currentVideoRetention(), {
    type: 'selected', file, generation,
  }))
}

function handleVideoInitialState(
  state: 'pending' | 'failed' | 'resolved',
  file: ArchiveMediaIntentFile,
  generation: number,
) {
  applyVideoRetention(reduceArchiveVideoRetention(currentVideoRetention(), {
    type: state, file, generation,
  }))
}

async function handleInlineMediaIntent(token: string) {
  const intent = peekArchiveMediaIntent(token)
  if (!intent) {
    restoreArchiveMediaEditor()
    return
  }
  if (intent.mediaType === 'audio' && !deferArchiveAudioIntent(token)) return
  const currentType = currentPublishMediaType()
  if (currentType === 'audio' && isAudioPageNavigationBlocked()) {
    if (pendingArchiveAudioIntentToken.value === token) pendingArchiveAudioIntentToken.value = ''
    consumeArchiveMediaIntent(token)
    showAudioNavigationBlockedToast()
    restoreArchiveMediaEditor()
    return
  }
  const currentState: ArchiveMediaEditorState | null = currentType
    ? {
        format: archiveFormat.value as 'image_text' | 'video' | 'audio',
        formData,
        initialMedia: archiveInitialMedia.value,
        hasSelectedMedia: hasArchiveMedia(currentType),
      }
    : null
  let transition = currentState
    ? transitionArchiveMediaEditorState(currentState, intent.mediaType, null)
    : null
  if (transition?.status === 'confirm') {
    transition = transitionArchiveMediaEditorState(currentState!, intent.mediaType, await confirmMediaFormatSwitch())
  }
  if (transition?.status === 'cancelled') {
    pendingArchiveAudioIntentToken.value = ''
    consumeArchiveMediaIntent(token)
    restoreArchiveMediaEditor()
    return
  }
  if (transition?.status === 'switched') clearArchiveMediaState()
  const nextFormat = intent.mediaType === 'image' ? 'image_text' : intent.mediaType
  enterArchiveEditor(nextFormat, createReturnTo.value, transition?.status === 'replaced')
  if (intent.mediaType === 'audio') consumeDeferredArchiveAudioIntent()
  else applyArchiveMediaIntent(token)
}

function restoreArchiveMediaEditor() {
  if (archiveFormat.value !== 'image_text' && archiveFormat.value !== 'video' && archiveFormat.value !== 'audio') return
  selectedSection.value = buildArchiveEditorSection(archiveFormat.value)
}

async function loadPostForEdit(postId: string) {
  if (!postId) return false
  editPostId.value = postId
  createReturnTo.value = `/pages/detail/index?postId=${encodeURIComponent(postId)}`
  try {
    const response = await postApi.get(editPostId.value)
    const currentPost = response?.post
    if (!currentPost || String(currentPost.authorId || '') !== String(userStore.openId || '')) {
      throw new Error('只能编辑自己发布的内容')
    }
    editPostSnapshot.value = currentPost
    const communityId = String(currentPost.communityId || '')
    if (communityId && communityId !== String(communityStore.currentCommunityId || '')) {
      await communityStore.switchCommunity(communityId)
    }
    await ensureSectionsLoaded()
    if (currentPost.area === 'archive') {
      const format = currentPost.format === 'text'
        ? 'text'
        : (currentPost.format === 'audio' ? 'audio' : (currentPost.format === 'video' ? 'video' : 'image_text'))
      archiveFormat.value = format
      const archiveSection = buildArchiveEditorSection(format)
      selectSection(archiveSection, { returnTo: createReturnTo.value })
      const archiveValues: Record<string, any> = {}
      for (const widget of archiveSection.widgets || []) {
        const fieldKey = String(widget.fieldKey || widget.widgetId)
        archiveValues[widget.widgetId] = fieldKey === 'topics'
          ? (Array.isArray(currentPost.topics) ? currentPost.topics : [])
          : currentPost.content?.[fieldKey]
      }
      Object.assign(formData, archiveValues)
      if (format === 'text') {
        textNoteTheme.value = currentPost.presentation?.textNoteTheme || 'paper'
      }
    } else if (currentPost.area === 'collaboration') {
      collaborationOnly.value = true
      let template = response?.collaborationTemplate
      if (!template && currentPost.collaborationTemplateId) {
        const templateResponse = await collaborationTemplateApi.get(currentPost.collaborationTemplateId)
        template = templateResponse?.template
      }
      if (!template) throw new Error('协作模板已不可用，暂时无法编辑')
      const collaborationSection = asCollaborationSection(template, communityId)
      selectSection(collaborationSection, { returnTo: createReturnTo.value })
      Object.assign(formData, JSON.parse(JSON.stringify(currentPost.content || {})))
    } else {
      let editSection = communityStore.currentSections.find((item: any) => item._id === currentPost.sectionId)
      if (!editSection && currentPost.sectionId) {
        const sectionResponse = await sectionApi.get(currentPost.sectionId)
        editSection = sectionResponse?.section
      }
      if (!editSection) throw new Error('原板块已不可用，暂时无法编辑')
      selectSection(editSection, { returnTo: createReturnTo.value })
      Object.assign(formData, JSON.parse(JSON.stringify(currentPost.content || {})))
      if (editSection.displayTemplate === 'text_note') {
        textNoteTheme.value = currentPost.presentation?.textNoteTheme || 'paper'
      }
    }
    uni.setNavigationBarTitle({ title: '编辑内容' })
    return true
  } catch (error: any) {
    editPostId.value = ''
    editPostSnapshot.value = null
    uni.showModal({
      title: '无法编辑',
      content: error?.message || '内容加载失败，请稍后重试',
      showCancel: false,
      success: () => openHierarchyParent(createReturnTo.value),
    })
    return true
  }
}

onShow(() => {
  hideNativeTabBar()
  updateCreateNavMetrics()
  if (editPostId.value || initialLoadPending.value) return
  // 返回页面（例如地图选择返回）时静默刷新，不再打断表单操作。
  void ensureSectionsLoaded()
  if (collaborationOnly.value) void ensureCollaborationTemplatesLoaded()
  if (!archiveFormat.value) {
    void consumeCreateSectionIntent()
    void consumeActivityInviteIntent()
  }
})

watch(() => communityStore.currentCommunityId, async () => {
  if (editPostId.value) return
  if (archiveFormat.value) enterArchiveEditor(archiveFormat.value, createReturnTo.value)
  else selectedSection.value = null
  await ensureSectionsLoaded()
  if (collaborationOnly.value) await ensureCollaborationTemplatesLoaded()
  if (!archiveFormat.value) await consumeCreateSectionIntent()
})

const createNavTitle = computed(() => resolveCreateNavTitle({
  isEditMode: isEditMode.value,
  sectionName: selectedSection.value?.name,
  isTextCoverStep: selectedSection.value?.displayTemplate === 'text_note' && textNoteStep.value !== 'compose',
}))

watch(createNavTitle, (title) => {
  uni.setNavigationBarTitle({ title })
}, { immediate: true })

function updateCreateNavMetrics() {
  let systemInfo: any = null
  let menuRect: any = null
  try { systemInfo = uni.getSystemInfoSync?.() || null } catch (_error) {}
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore wx is injected by the mini-program runtime.
    if (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function') {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore wx is injected by the mini-program runtime.
      menuRect = wx.getMenuButtonBoundingClientRect()
    }
  } catch (_error) {}
  const metrics = computeCreateNavMetrics({
    isH5: typeof window !== 'undefined' && typeof document !== 'undefined',
    statusBarHeight: Number(systemInfo?.statusBarHeight || 0),
    safeAreaTop: Number(systemInfo?.safeArea?.top || 0),
    menuTop: Number(menuRect?.top || 0),
    menuHeight: Number(menuRect?.height || 0),
  })
  createStatusBarHeight.value = metrics.statusBarHeight
  createNavRowHeight.value = metrics.navRowHeight
}

try {
  ;(uni as any).$on?.(CREATE_SECTION_EVENT, handleCreateSectionIntentEvent)
} catch (_error) {}

onBeforeUnmount(() => {
  try {
    ;(uni as any).$off?.(CREATE_SECTION_EVENT, handleCreateSectionIntentEvent)
  } catch (_error) {}
  releaseArchiveObjectUrls()
  if (pendingArchiveAudioIntentToken.value) {
    discardArchiveMediaIntent(pendingArchiveAudioIntentToken.value)
    pendingArchiveAudioIntentToken.value = ''
  }
  archiveInitialAudioFiles.value = []
  removeH5BeforeUnload()
})

async function handleJoin() {
  joining.value = true
  try {
    const res = await memberApi.apply(communityStore.currentCommunityId)
    if ((res as any).status === 'active') {
      await communityStore.loadMyCommunities({ loadSections: false })
      uni.showToast({ title: '加入成功', icon: 'success' })
    } else {
      await communityStore.refreshMembershipStatus(communityStore.currentCommunityId)
      uni.showToast({ title: '申请已提交，等待审批', icon: 'none' })
    }
  } catch (error: any) {
    uni.showModal({ title: '加入失败', content: error?.message ?? '请重试' })
  } finally {
    joining.value = false
  }
}

function goLogin() {
  uni.switchTab({ url: '/pages/profile/index' })
}

function goOnboarding() {
  openOnboardingPreservingStack({ mode: 'discover' })
}

function selectSection(section: any, options: { returnTo?: string; preserveForm?: boolean } = {}) {
  if (isActivityInviteMode.value) return
  selectedSection.value = section
  createReturnTo.value = normalizeRouteUrl(options.returnTo)
  if (!options.preserveForm) Object.keys(formData).forEach((key) => delete formData[key])
  textNoteStep.value = 'compose'
  textNoteTheme.value = 'paper'
  textNoteDeck.value = null
  textNoteCurrentPage.value = 1
  textNoteLayoutPhase.value = null
  textNoteLayoutGeneration += 1
  if (!options.preserveForm) {
    for (const widget of section?.widgets || []) {
      if (widget?.type === 'topic' && widget?.widgetId) {
        formData[String(widget.widgetId)] = []
      }
    }
  }
  if (!options.preserveForm) restoreDraft()
}

function handleFormBack() {
  if (archiveFormat.value === 'audio' && isAudioPageNavigationBlocked()) {
    showAudioNavigationBlockedToast()
    return
  }
  if (isEditMode.value) {
    openHierarchyParent(createReturnTo.value)
    return
  }
  if (isTextNoteCreateMode.value && textNoteStep.value !== 'compose') {
    returnToPreviousTextNoteStep()
    return
  }
  handleBackToSectionPicker()
}

function waitForTextNoteLayout(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}

async function generateTextNoteLayout(theme: TextNoteTheme, enterPreview: boolean) {
  const generation = ++textNoteLayoutGeneration
  try {
    textNoteLayoutPhase.value = 0
    await waitForTextNoteLayout(80)
    if (generation !== textNoteLayoutGeneration) return

    textNoteLayoutPhase.value = 1
    const nextDeck = createTextNoteDeck({
      title: textNoteContent.value.title,
      body: textNoteFullBody.value,
      theme,
    })
    await waitForTextNoteLayout(80)
    if (generation !== textNoteLayoutGeneration) return

    textNoteLayoutPhase.value = 2
    await waitForTextNoteLayout(80)
    if (generation !== textNoteLayoutGeneration) return

    textNoteTheme.value = theme
    textNoteDeck.value = nextDeck
    if (enterPreview) {
      textNoteStep.value = 'cover'
      textNoteCurrentPage.value = 1
    } else if (textNoteStep.value === 'body') {
      textNoteCurrentPage.value = Math.min(
        nextDeck.pages.length,
        Math.max(2, textNoteCurrentPage.value),
      )
    } else {
      textNoteCurrentPage.value = 1
    }
  } catch (_error) {
    if (generation === textNoteLayoutGeneration) {
      uni.showToast({ title: '排版生成失败，请重试', icon: 'none' })
    }
  } finally {
    if (generation === textNoteLayoutGeneration) textNoteLayoutPhase.value = null
  }
}

async function openTextNoteCover() {
  if (!textNoteContent.value.title) {
    uni.showToast({ title: '请填写标题', icon: 'none' })
    return
  }
  if (!textNoteFullBody.value) {
    uni.showToast({ title: '请填写正文', icon: 'none' })
    return
  }
  await generateTextNoteLayout(textNoteTheme.value, true)
}

async function selectTextNoteTheme(theme: TextNoteTheme) {
  if (theme === textNoteTheme.value && textNoteDeck.value) return
  await generateTextNoteLayout(theme, false)
}

function returnToTextNoteCompose() {
  textNoteLayoutGeneration += 1
  textNoteLayoutPhase.value = null
  textNoteStep.value = 'compose'
  textNoteCurrentPage.value = 1
}

function openTextNoteBodyPreview() {
  if (!textNoteDeck.value) {
    uni.showToast({ title: '请先完成排版', icon: 'none' })
    return
  }
  textNoteStep.value = 'body'
  textNoteCurrentPage.value = 2
}

function handleTextNotePageChange(page: number) {
  textNoteCurrentPage.value = page
}

function handleTextNotePreviewAction() {
  if (textNoteStep.value === 'cover') {
    openTextNoteBodyPreview()
    return
  }
  void handleSubmit()
}

function returnToPreviousTextNoteStep() {
  if (textNoteStep.value === 'body') {
    textNoteStep.value = 'cover'
    textNoteCurrentPage.value = 1
    return
  }
  returnToTextNoteCompose()
}

function handleCreateNavBack() {
  if (isTextNotePreview.value) {
    returnToPreviousTextNoteStep()
    return
  }
  handlePageExit()
}

function handleBackToSectionPicker() {
  if (archiveFormat.value === 'video' && shouldBlockVideoNavigation({ navigationBlocked: videoNavigationBlocked.value, uploading: videoUploading.value })) {
    showVideoNavigationBlockedToast()
    return
  }
  if (archiveFormat.value === 'audio' && isAudioPageNavigationBlocked()) {
    showAudioNavigationBlockedToast()
    return
  }
  if (archiveFormat.value === 'image_text' || archiveFormat.value === 'video' || archiveFormat.value === 'audio') {
    if (archiveFormat.value === 'audio') {
      Object.keys(formData).forEach((key) => delete formData[key])
      archiveInitialAudioFiles.value = []
      audioPublishReady.value = false
    }
    selectedSection.value = null
    return
  }
  const returnTo = createReturnTo.value
  if (returnTo) {
    if (isActivityInviteMode.value) {
      clearActivityInviteMode()
    } else {
      selectedSection.value = null
      createReturnTo.value = ''
      Object.keys(formData).forEach((key) => delete formData[key])
    }
    openHierarchyParent(returnTo)
    return
  }
  if (isActivityInviteMode.value) {
    clearActivityInviteMode()
    return
  }
  selectedSection.value = null
  Object.keys(formData).forEach((key) => delete formData[key])
}

function clearActivityInviteMode() {
  isActivityInviteMode.value = false
  activityInviteSourcePostId.value = ''
  createReturnTo.value = ''
  selectedSection.value = null
  Object.keys(formData).forEach((key) => delete formData[key])
  try {
    uni.removeStorageSync(ACTIVITY_INVITE_CREATE_INTENT_KEY)
  } catch {}
}

function isGuideRouteStatWidget(widget: any) {
  if (!isGuideCreateMode.value) return false
  const label = String(widget?.label || '').replace(/\s/g, '')
  const fieldKey = String(widget?.fieldKey || '').toLowerCase()
  return [
    '距离',
    '最高海拔',
    '累计爬升',
    '参考用时',
    '驾车到达用时',
  ].includes(label) || [
    'distance',
    'routedistance',
    'totaldistance',
    'mileage',
    'highestaltitude',
    'altitude',
    'maxaltitude',
    'totalclimb',
    'climb',
    'ascent',
    'referenceduration',
    'duration',
    'timecost',
    'driveduration',
    'drivetime',
    'drivingtime',
    'arrivalduration',
    'arrivaltime',
  ].includes(fieldKey)
}

function isGuideLocationWidget(widget: any) {
  if (!isGuideCreateMode.value) return false
  return String(widget?.type || '') === 'location'
}

function isGuideTrackWidget(widget: any) {
  if (!isGuideCreateMode.value) return false
  const label = String(widget?.label || '').replace(/\s/g, '')
  const fieldKey = String(widget?.fieldKey || '').toLowerCase()
  return label.includes('两步路') || label.includes('轨迹') || fieldKey.includes('track')
}

function getGuideMainWidgets(widgets: any[]) {
  if (!isGuideCreateMode.value) return null
  const sorted = widgets.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
  const imageWidget = sorted.find((widget) => widget.type === 'image_group') || null
  const titleWidget = sorted.find((widget) => {
    if (!['short_text', 'summary'].includes(widget.type)) return false
    const label = String(widget.label || '').replace(/\s/g, '')
    const fieldKey = String(widget.fieldKey || '').toLowerCase()
    return fieldKey === 'title' || fieldKey.includes('title') || ['标题', '名称', '名字'].some((item) => label.includes(item))
  }) || null
  const bodyWidget = sorted.find((widget) => ['rich_text', 'rich_note', 'summary'].includes(widget.type) && widget.widgetId !== titleWidget?.widgetId) || null
  return { imageWidget, titleWidget, bodyWidget }
}

function isGuideMainWidget(widget: any, guideMain: any) {
  return [guideMain.imageWidget, guideMain.titleWidget, guideMain.bodyWidget]
    .some((item) => item?.widgetId && item.widgetId === widget.widgetId)
}

async function ensureSectionsLoaded() {
  const communityId = String(communityStore.currentCommunityId || '')
  if (!communityId || communityStore.currentSections.length > 0) return
  try {
    await communityStore.switchCommunity(communityId)
  } catch (_error) {}
}

async function ensureCollaborationTemplatesLoaded(force = false) {
  if (!force && communityStore.collaborationTemplatesReady) return
  if (collaborationTemplatesLoad) return collaborationTemplatesLoad

  collaborationTemplatesError.value = ''
  collaborationTemplatesLoad = (async () => {
    try {
      const response = await collaborationTemplateApi.listActive()
      communityStore.setCollaborationTemplates(
        Array.isArray(response?.templates) ? response.templates : [],
      )
    } catch (error: any) {
      collaborationTemplatesError.value = error?.message || '请稍后重试'
    }
  })()

  try {
    await collaborationTemplatesLoad
  } finally {
    collaborationTemplatesLoad = null
  }
}

function retryCollaborationTemplates() {
  void ensureCollaborationTemplatesLoaded(true)
}

function handleCreateSectionIntentEvent(payload?: { sectionId?: string; returnTo?: string }) {
  void consumeCreateSectionIntent(payload)
}

function readCreateSectionIntent(options?: any) {
  const querySectionId = String(options?.sectionId || '').trim()
  const queryReturnTo = String(options?.returnTo || '').trim()
  if (querySectionId) return { sectionId: querySectionId, returnTo: queryReturnTo, removeStored: false }

  try {
    const saved = uni.getStorageSync(CREATE_SECTION_INTENT_KEY)
    const sectionId = String(saved?.sectionId || '').trim()
    const returnTo = String(saved?.returnTo || '').trim()
    const createdAt = Number(saved?.createdAt || 0)
    if (sectionId && createdAt && Date.now() - createdAt <= CREATE_SECTION_INTENT_TTL_MS) {
      return { sectionId, returnTo, removeStored: true }
    }
    if (sectionId || createdAt) uni.removeStorageSync(CREATE_SECTION_INTENT_KEY)
  } catch (_error) {}

  return null
}

async function consumeCreateSectionIntent(options?: any) {
  const intent = readCreateSectionIntent(options)
  if (!intent || isActivityInviteMode.value) return
  await ensureSectionsLoaded()
  const target = activeSections.value.find((section: any) => String(section?._id || '') === intent.sectionId)
  if (!target) return
  selectSection(target, { returnTo: intent.returnTo })
  if (intent.removeStored) {
    try {
      uni.removeStorageSync(CREATE_SECTION_INTENT_KEY)
    } catch (_error) {}
  }
}

function readActivityInviteIntent(options?: any) {
  const queryMode = String(options?.mode || '')
  const querySourcePostId = String(options?.sourcePostId || '').trim()
  const queryReturnTo = String(options?.returnTo || '').trim()
  if (queryMode === 'activityInvite' && querySourcePostId) {
    return { sourcePostId: querySourcePostId, returnTo: queryReturnTo }
  }
  try {
    const saved = uni.getStorageSync(ACTIVITY_INVITE_CREATE_INTENT_KEY)
    const sourcePostId = String(saved?.sourcePostId || '').trim()
    const returnTo = String(saved?.returnTo || '').trim()
    const createdAt = Number(saved?.createdAt || 0)
    if (sourcePostId && Date.now() - createdAt <= ACTIVITY_INVITE_INTENT_TTL_MS) {
      return { sourcePostId, returnTo }
    }
    if (sourcePostId) uni.removeStorageSync(ACTIVITY_INVITE_CREATE_INTENT_KEY)
  } catch {}
  return null
}

async function consumeActivityInviteIntent(options?: any) {
  const intent = readActivityInviteIntent(options)
  if (!intent || activityInviteLoading.value || activityInviteSourcePostId.value === intent.sourcePostId) return
  activityInviteLoading.value = true
  try {
    const state = await postApi.getActivityInviteState(intent.sourcePostId, !userStore.isLoggedIn)
    if (state?.invite?.postId) {
      uni.showToast({ title: '已有邀约，去参与', icon: 'none' })
      try {
        uni.removeStorageSync(ACTIVITY_INVITE_CREATE_INTENT_KEY)
      } catch {}
      uni.navigateTo({ url: `/pages/detail/index?postId=${encodeURIComponent(state.invite.postId)}` })
      return
    }
    const targetSection = state?.targetSection
    if (!targetSection?.widgets?.length) {
      throw new Error('邀约板块未准备好，请稍后重试')
    }
    isActivityInviteMode.value = true
    activityInviteSourcePostId.value = intent.sourcePostId
    createReturnTo.value = normalizeRouteUrl(intent.returnTo)
    selectedSection.value = Object.assign({}, targetSection, {
      _id: targetSection._id || targetSection.sectionId || 'activity_invite_virtual',
      name: targetSection.name || '出游邀约',
      type: 'realtime',
    })
    Object.keys(formData).forEach((key) => delete formData[key])
    if (state.prefill?.title) {
      formData[ACTIVITY_INVITE_WIDGET_IDS.title] = `${state.prefill.title}邀约`
    }
    if (state.prefill?.location) {
      formData[ACTIVITY_INVITE_WIDGET_IDS.location] = state.prefill.location
    }
  } catch (error: any) {
    uni.showModal({ title: '发起召集失败', content: error?.message || '请稍后重试' })
    clearActivityInviteMode()
  } finally {
    activityInviteLoading.value = false
  }
}

async function uploadImages(tempPaths: string[]): Promise<string[]> {
  return Promise.all(tempPaths.map(async (path) => {
    if (path.startsWith('cloud://')) return Promise.resolve(path)
    const ext = path.startsWith('blob:') ? 'jpg' : (path.split('.').pop()?.split('?')[0] || 'jpg')
    const cloudPath = `posts/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`
    const result = await uploadCloudFile({ cloudPath, source: path })
    // #ifdef H5
    if ((import.meta as any).env?.DEV) {
      const key = 'hh-h5-smoke-uploaded-file-ids'
      const current = JSON.parse(sessionStorage.getItem(key) || '[]')
      sessionStorage.setItem(key, JSON.stringify([...current, result.fileID]))
    }
    // #endif
    return result.fileID
  }))
}

async function uploadNoteBlockImages(blocks: any[]): Promise<any[]> {
  return Promise.all((blocks || []).map(async (block) => {
    if (!block || block.type !== 'image') return block
    const uploaded = await uploadImages([String(block.fileID || '')])
    return Object.assign({}, block, { fileID: uploaded[0] })
  }))
}

function showModalAsync(options: { title: string; content: string }) {
  return new Promise<void>((resolve) => {
    uni.showModal({
      title: options.title,
      content: options.content,
      showCancel: false,
      success: () => resolve(),
      fail: () => resolve(),
    })
  })
}

async function handleAuditSubmitResult(result: any) {
  const auditStatus = String(result?.auditStatus || 'pass')
  const auditReason = String(result?.auditReason || '')
  if (auditStatus === 'rejected') {
    await showModalAsync({
      title: '发布未通过',
      content: auditReason || '内容未通过审核，请修改后再提交。',
    })
    return
  }

  if (auditStatus === 'pending' || auditStatus === 'review') {
    await showModalAsync({
      title: '已提交审核',
      content: auditStatus === 'review'
        ? '内容需要人工复核，通过后会展示在社区里。'
        : '图片或音频正在安全审核，通过后将自动发布。',
    })
  } else {
    try {
      uni.setStorageSync(HOME_REFRESH_AFTER_POST_KEY, {
        communityId: communityStore.currentCommunityId,
        sectionId: selectedSection.value?._id || '',
        postId: result?.postId || '',
        createdAt: Date.now(),
      })
    } catch {}
    uni.showToast({ title: '发布成功', icon: 'success' })
    clearDraft()
  }

  selectedSection.value = null
  createReturnTo.value = ''
  uni.switchTab({ url: '/pages/index/index' })
}

async function handleEditSubmitResult(result: any) {
  const auditStatus = String(result?.auditStatus || 'pass')
  const auditReason = String(result?.auditReason || '')
  if (auditStatus === 'rejected') {
    await showModalAsync({
      title: '修改未通过',
      content: auditReason || '内容未通过审核，请修改后再保存。',
    })
    return
  }
  if (auditStatus === 'pending' || auditStatus === 'review') {
    await showModalAsync({
      title: '修改已提交审核',
      content: auditStatus === 'review'
        ? '修改内容需要人工复核，通过后会更新。'
        : '图片或音频正在安全审核，通过后将自动更新。',
    })
  } else {
    uni.showToast({ title: '保存成功', icon: 'success' })
  }
  const returnTo = createReturnTo.value || `/pages/detail/index?postId=${encodeURIComponent(editPostId.value)}`
  setTimeout(() => openHierarchyParent(returnTo), 350)
}

function saveDraft() {
  if (!selectedSection.value) return
  if (archiveFormat.value === 'audio') return
  try {
    uni.setStorageSync(currentDraftStorageKey(), {
      communityId: communityStore.currentCommunityId,
      format: archiveFormat.value || '',
      sectionId: selectedSection.value._id,
      collaborationTemplateId: isCollaborationSection(selectedSection.value)
        ? selectedSection.value.collaborationTemplateId
        : undefined,
      sectionName: selectedSection.value.name,
      content: JSON.parse(JSON.stringify(formData)),
      presentation: isTextNoteCreateMode.value ? { textNoteTheme: textNoteTheme.value } : undefined,
      savedAt: Date.now(),
    })
    uni.showToast({ title: '已保存草稿', icon: 'success' })
  } catch (_error) {
    uni.showToast({ title: '保存失败', icon: 'none' })
  }
}

function handlePageExit() {
  if (archiveFormat.value === 'video' && shouldBlockVideoNavigation({ navigationBlocked: videoNavigationBlocked.value, uploading: videoUploading.value })) {
    showVideoNavigationBlockedToast()
    return
  }
  if (archiveFormat.value === 'audio' && isAudioPageNavigationBlocked()) {
    showAudioNavigationBlockedToast()
    return
  }
  const returnTo = createReturnTo.value
  if (returnTo) {
    openHierarchyParent(returnTo)
    return
  }
  navigateBackOrHome()
}

function showVideoNavigationBlockedToast() {
  uni.showToast({
    title: videoNavigationBlocked.value ? '请重试或移除失败封面' : '视频正在上传，请稍候或取消后返回',
    icon: 'none',
  })
}

function showAudioNavigationBlockedToast() {
  uni.showToast({
    title: audioSubmissionInFlight.value
      ? '音频帖子正在提交，请稍候'
      : (audioUploading.value ? '音频或封面正在处理，请稍候' : '请重试或移除处理失败的音轨或封面'),
    icon: 'none',
  })
}

onBackPress(() => {
  handleCreateNavBack()
  return true
})

let h5BeforeUnloadInstalled = false
function handleH5BeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = ''
}
function removeH5BeforeUnload() {
  // #ifdef H5
  if (h5BeforeUnloadInstalled) window.removeEventListener('beforeunload', handleH5BeforeUnload)
  // #endif
  h5BeforeUnloadInstalled = false
}
watch([archiveFormat, videoNavigationBlocked, videoUploading, audioNavigationBlocked, audioUploading, audioSubmissionInFlight], () => {
  // #ifdef H5
  const blocked = (
    archiveFormat.value === 'video'
    && shouldBlockVideoNavigation({ navigationBlocked: videoNavigationBlocked.value, uploading: videoUploading.value })
  ) || (archiveFormat.value === 'audio' && isAudioPageNavigationBlocked())
  if (blocked && !h5BeforeUnloadInstalled) {
    window.addEventListener('beforeunload', handleH5BeforeUnload)
    h5BeforeUnloadInstalled = true
  } else if (!blocked) removeH5BeforeUnload()
  // #endif
}, { immediate: true })

function currentDraftStorageKey() {
  const scope = archiveFormat.value || (isCollaborationSection(selectedSection.value)
    ? `collaboration:${selectedSection.value?.collaborationTemplateId || ''}`
    : `section:${selectedSection.value?._id || ''}`)
  return createDraftStorageKey(communityStore.currentCommunityId, scope)
}

function restoreDraft() {
  if (!selectedSection.value || isEditMode.value) return
  if (archiveFormat.value === 'audio') return
  try {
    const draft = uni.getStorageSync(currentDraftStorageKey())
    if (!draft || String(draft.communityId || '') !== String(communityStore.currentCommunityId || '')) return
    if (String(draft.format || '') !== String(archiveFormat.value || '')) return
    Object.assign(formData, JSON.parse(JSON.stringify(draft.content || {})))
    if (archiveFormat.value === 'text' && draft.presentation?.textNoteTheme) {
      textNoteTheme.value = draft.presentation.textNoteTheme
    }
  } catch {}
}

function clearDraft() {
  try {
    uni.removeStorageSync(currentDraftStorageKey())
  } catch (_error) {}
}

async function settleAudioSubmitEditor(
  editor: AudioPublishEditorSubmissionHandle,
  outcome: 'accepted' | 'retry',
) {
  try {
    if (outcome === 'accepted') await editor.finalizePendingUploadsAfterSubmit()
    else await editor.returnPendingUploadsAfterSubmit()
  } catch {
    // Submission has already settled on the server. Pending-source cleanup is
    // best effort and must not turn a successful create/update into a failure.
    console.warn('[audio-publish] submission ownership settlement failed')
  }
}

async function handleSubmit() {
  if (!selectedSection.value || submitting.value) return
  if (archiveFormat.value === 'video' && !videoPublishReady.value) {
    uni.showToast({ title: videoUploading.value ? '视频仍在上传，请稍候' : '请先完成视频和封面处理', icon: 'none' })
    return
  }
  if (archiveFormat.value === 'audio' && !audioPublishReady.value) {
    uni.showToast({
      title: audioUploading.value ? '音频或封面仍在处理，请稍候' : '请完成帖子标题、曲目标题、音频和封面处理',
      icon: 'none',
    })
    return
  }
  let audioSubmitEditor: AudioPublishEditorSubmissionHandle | null = null
  let audioSubmissionClaimed = false
  submitting.value = true
  try {
    const sectionId = selectedSection.value._id
    const content = Object.assign({}, formData)
    for (const widget of editableWidgets.value) {
      const value = content[widget.widgetId]
      const isEmpty =
        value === undefined ||
        value === null ||
        value === '' ||
        (Array.isArray(value) && value.length === 0) ||
        (widget.type === 'rich_note' && isRichNoteEmpty(value))
      if (widget.required && isEmpty) {
        uni.showToast({ title: `请填写${widget.label}`, icon: 'none' })
        return
      }
      // 媒体组由 admin 后台维护，普通用户发帖不携带该字段
      if (
        (widget.type === 'video_group' && archiveFormat.value !== 'video')
        || (widget.type === 'audio_group' && archiveFormat.value !== 'audio')
      ) {
        delete content[widget.widgetId]
        continue
      }
      if (widget.type === 'image_group' && Array.isArray(content[widget.widgetId])) {
        content[widget.widgetId] = await uploadImages(content[widget.widgetId])
      }
      if (widget.type === 'note_blocks' && Array.isArray(content[widget.widgetId])) {
        content[widget.widgetId] = await uploadNoteBlockImages(content[widget.widgetId])
      }
      if (widget.type === 'rich_note') {
        content[widget.widgetId] = await uploadRichNoteImages(content[widget.widgetId], async (path) => {
          const uploaded = await uploadImages([path])
          return uploaded[0]
        })
      }
    }

    let archiveContent: Record<string, any> | null = null
    if (archiveFormat.value) {
      archiveContent = {}
      for (const widget of editableWidgets.value) {
        if (String(widget.fieldKey || '') === 'topics') continue
        archiveContent[String(widget.fieldKey || widget.widgetId)] = content[widget.widgetId]
      }
    }
    const archiveTopics = archiveFormat.value
      ? editableWidgets.value
          .filter((widget: any) => String(widget.fieldKey || '') === 'topics')
          .flatMap((widget: any) => Array.isArray(content[widget.widgetId]) ? content[widget.widgetId] : [])
      : []
    const updateOptions = archiveFormat.value
      ? {
          topics: archiveTopics,
          presentation: archiveFormat.value === 'text' ? { textNoteTheme: textNoteTheme.value } : undefined,
        }
      : {
          presentation: isTextNoteCreateMode.value ? { textNoteTheme: textNoteTheme.value } : undefined,
        }
    if (archiveFormat.value === 'audio') {
      audioSubmitEditor = requireAudioPublishEditorSubmissionHandle(audioEditorRef.value)
      if (!audioSubmitEditor.claimPendingUploadsForSubmission()) {
        uni.showToast({ title: '音频编辑器当前无法提交，请稍后重试', icon: 'none' })
        return
      }
      audioSubmissionClaimed = true
      audioSubmissionInFlight.value = true
    }
    const result: any = isEditMode.value
      ? await postApi.update(editPostId.value, archiveContent || content, updateOptions)
      : isActivityInviteMode.value
      ? await postApi.createActivityInvite(activityInviteSourcePostId.value, content)
      : archiveFormat.value
        ? await postApi.createArchive({
            communityId: communityStore.currentCommunityId,
            area: 'archive',
            format: archiveFormat.value,
            topics: archiveTopics,
            content: archiveContent || {},
            presentation: archiveFormat.value === 'text' ? { textNoteTheme: textNoteTheme.value } : undefined,
          } as ArchivePostCreateParams)
      : isCollaborationSection(selectedSection.value)
        ? await postApi.createCollaboration({
            communityId: communityStore.currentCommunityId,
            collaborationTemplateId: selectedSection.value.collaborationTemplateId,
            content,
          })
      : await postApi.create({
          communityId: communityStore.currentCommunityId,
          sectionId,
          content,
          presentation: isTextNoteCreateMode.value
            ? { textNoteTheme: textNoteTheme.value }
            : undefined,
        })
    if (audioSubmitEditor && audioSubmissionClaimed) {
      if (shouldCleanupPendingAudioAfterSubmit(result?.auditStatus)) {
        // The accepted post already references finalized copies. Lock this editor
        // before deleting its pending sources so finally cannot reopen submit.
        audioPublishReady.value = false
        await settleAudioSubmitEditor(audioSubmitEditor, 'accepted')
      } else {
        await settleAudioSubmitEditor(audioSubmitEditor, 'retry')
      }
      audioSubmissionClaimed = false
      audioSubmissionInFlight.value = false
    }
    // #ifdef H5
    if (import.meta.env.DEV && result?.postId) {
      sessionStorage.setItem('hh-h5-smoke-last-created-post-id', String(result.postId))
    }
    // #endif
    if (!isEditMode.value && isActivityInviteMode.value) {
      try {
        uni.removeStorageSync(ACTIVITY_INVITE_CREATE_INTENT_KEY)
      } catch {}
    }
    if (isEditMode.value) await handleEditSubmitResult(result)
    else await handleAuditSubmitResult(result)
  } catch (error) {
    if (audioSubmitEditor && audioSubmissionClaimed) {
      await settleAudioSubmitEditor(audioSubmitEditor, 'retry')
      audioSubmissionClaimed = false
      audioSubmissionInFlight.value = false
    }
    console.error('[create] submission failed', error)
    uni.showModal({
      title: isEditMode.value ? '保存失败' : '发布失败',
      content: '请稍后重试。',
      showCancel: false,
    })
  } finally {
    submitting.value = false
  }
}
</script>

<style lang="scss" scoped>
.create-page {
  padding: 0;
  background: #f4f5f9;
  min-height: 100vh;
  overflow-x: hidden;
}

.create-custom-nav {
  position: sticky;
  top: 0;
  z-index: 100;
  padding-top: env(safe-area-inset-top);
  background: rgba(244, 245, 249, 0.96);
}

.create-custom-nav__row {
  height: var(--create-nav-row-height, 54px);
  padding: 0 24rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.create-custom-nav__back,
.create-custom-nav__spacer,
.create-custom-nav__edit {
  width: 72rpx;
  height: 72rpx;
  margin: 0;
}

.create-custom-nav__back {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--hh-color-text-primary);
  font-size: 64rpx;
  line-height: 64rpx;
}

.create-custom-nav__back::after { border: 0; }
.create-custom-nav__title { font-size: 34rpx; font-weight: 600; color: var(--hh-color-text-primary); }
.create-custom-nav__edit {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--hh-color-brand-strong);
  font-size: 28rpx;
  line-height: 72rpx;
  font-weight: $hh-font-weight-medium;
}
.create-custom-nav__edit::after { border: 0; }

.title {
  font-size: var(--hh-text-heading-md-size);
  font-weight: $hh-font-weight-medium;
  color: var(--hh-color-text-primary);
  display: block;
  margin-bottom: $hh-space-lg;
}

.section-picker {
  padding: $hh-space-lg var(--hh-page-x) calc(132rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.section-option {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $hh-space-lg;
  border: 1rpx solid var(--hh-color-line);
  border-radius: var(--hh-radius-card);
  background: var(--hh-color-card);
  box-shadow: var(--hh-shadow-soft);
  margin-bottom: $hh-space-sm;
}

.section-name {
  font-size: $hh-font-body-lg;
  color: var(--hh-color-text-primary);
}

.form-header {
  display: flex;
  align-items: center;
  gap: $hh-space-sm;
  flex-wrap: wrap;
}

.invite-mode-tag {
  padding: 4rpx 12rpx;
  border-radius: $hh-radius-full;
  background: var(--hh-color-brand-soft);
  color: var(--hh-color-brand-strong);
  font-size: $hh-font-caption;
}

.arrow {
  font-size: $hh-font-h3;
  color: $hh-color-text-mute;
}

.empty-hint {
  padding: $hh-space-xl 0;
  text-align: center;
}

.form-header {
  margin-bottom: $hh-space-lg;
}

.form--figma {
  margin: 0;
  padding: 24rpx 32rpx calc(240rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  min-height: calc(100vh - var(--create-nav-total-height, 116px));
  overflow-x: hidden;
}

.form--figma.form--text-note {
  padding: 24rpx 0 0;
  padding-left: 0;
  padding-right: 0;
  min-height: calc(100vh - var(--create-nav-total-height, 116px));
}

.figma-form-list {
  display: grid;
  gap: 24rpx;
  min-width: 0;
  max-width: 100%;
}

.figma-guide-main-card,
.figma-image-note-main-card,
.figma-activity-main-card {
  padding: 32rpx;
  border-radius: 24rpx;
  background: #fff;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 32rpx;
}

.figma-image-note-tools {
  min-width: 0;
  padding: 24rpx 28rpx;
  display: flex;
  align-items: center;
  gap: 16rpx;
  border-radius: 24rpx;
  background: #fff;
  box-sizing: border-box;
}

.form--image-note :deep(.widget-editor--guide-cover .add-icon) {
  color: #ff2442;
}

.form--image-note .btn-primary {
  background: var(--hh-color-brand-primary);
}

.figma-ai-write {
  display: flex;
  align-items: center;
  gap: 12rpx;
  color: var(--hh-color-brand-primary);
  font-size: var(--hh-text-body-lg-size);
  font-weight: $hh-font-weight-bold;
  line-height: var(--hh-text-body-lg-line);
}

.figma-ai-icon {
  font-size: 32rpx;
  line-height: 1;
}

.figma-route-stats-card {
  overflow: hidden;
  border-radius: 24rpx;
  background: #fff;
  min-width: 0;
  max-width: 100%;
}

.section-tag {
  font-size: $hh-font-body;
  color: var(--hh-color-brand-strong);
}

.empty-widgets-hint {
  margin-top: $hh-space-xl;
  padding: $hh-space-lg;
  border: 1rpx dashed var(--hh-color-line);
  border-radius: var(--hh-radius-card);
  background: var(--hh-color-card);
  text-align: center;
}
.empty-widgets-title {
  display: block;
  font-size: $hh-font-body-lg;
  color: var(--hh-color-text-primary);
  margin-bottom: $hh-space-sm;
  font-weight: $hh-font-weight-medium;
}
.empty-widgets-desc {
  display: block;
  font-size: $hh-font-caption;
  color: var(--hh-color-text-tertiary);
  line-height: 1.6;
}

.attendance-hint {
  width: 100%;
  max-width: 100%;
  margin-bottom: $hh-space-lg;
  padding: $hh-space-md;
  border-radius: var(--hh-radius-card);
  background: var(--hh-color-brand-soft);
  box-sizing: border-box;
}

.attendance-label {
  display: block;
  font-size: $hh-font-body;
  color: var(--hh-color-text-primary);
  margin-bottom: $hh-space-xs;
}

.attendance-desc {
  display: block;
  font-size: $hh-font-caption;
  color: var(--hh-color-text-tertiary);
}

.btn-primary {
  flex: 1;
  height: 96rpx;
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  background: var(--hh-color-brand-primary);
  color: #fff;
  border: none;
  border-radius: $hh-radius-full;
  font-size: var(--hh-text-body-lg-size);
  font-weight: $hh-font-weight-bold;
  line-height: 96rpx;
  box-shadow: none;
}

.btn-primary::after {
  border: none;
}

.btn-primary[disabled] {
  opacity: $hh-opacity-disabled;
}

.submit-dock {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: $hh-z-sticky;
  display: flex;
  align-items: center;
  gap: 64rpx;
  padding: 32rpx 32rpx calc(32rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #fff;
}

.draft-btn {
  width: 112rpx;
  min-width: 112rpx;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--hh-color-text-primary);
  font-size: var(--hh-text-body-base-size);
  line-height: 1.35;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  white-space: nowrap;
}

.draft-btn::after {
  border: none;
}

.draft-icon {
  width: 48rpx;
  height: 48rpx;
  display: block;
}

.btn-primary-plain {
  margin-top: $hh-space-sm;
  background: var(--hh-color-card);
  color: var(--hh-color-brand-primary);
  border: 2rpx solid var(--hh-color-brand-primary);
  border-radius: var(--hh-radius-card);
  font-size: $hh-font-body;
}

.btn-primary-plain[disabled] {
  opacity: $hh-opacity-disabled;
}

.text-note-compose,
.text-note-preview-step {
  padding: 32rpx 32rpx calc(156rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.text-note-preview-step {
  padding: 24rpx 0 calc(216rpx + env(safe-area-inset-bottom));
}

.text-note-compose {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  min-height: calc(100vh - var(--create-nav-total-height, 116px) - 24rpx);
  padding: 32rpx 32rpx calc(32rpx + env(safe-area-inset-bottom));
}

.text-note-editor-card {
  flex: 1;
  min-height: 620rpx;
}

.text-note-compose-actions,
.text-note-cover-actions {
  display: flex;
  align-items: center;
  gap: 32rpx;
  margin-top: 36rpx;
}

.text-note-compose-actions {
  margin-top: 16rpx;
}

.text-note-preview {
  width: calc(100% - 64rpx);
  margin: 0 32rpx 20rpx;
}

.text-note-theme-scroll {
  width: 100%;
  height: 240rpx;
}

.text-note-theme-list {
  display: inline-flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 4rpx 32rpx 16rpx;
}

.text-note-theme-option {
  width: 148rpx;
  flex: 0 0 148rpx;
  padding: 4rpx;
  border: 4rpx solid transparent;
  border-radius: 20rpx;
  box-sizing: border-box;
}

.text-note-theme-option--active {
  border-color: var(--hh-color-brand-primary);
}

.text-note-theme-label {
  display: block;
  margin-top: 10rpx;
  overflow: hidden;
  color: var(--hh-color-text-secondary);
  font-size: 21rpx;
  line-height: 30rpx;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.text-note-theme-option--active .text-note-theme-label {
  color: var(--hh-color-brand-strong);
  font-weight: $hh-font-weight-bold;
}

.text-note-publish-tools {
  width: calc(100% - 64rpx);
  margin: 4rpx 32rpx 0;
}

.text-note-cover-actions {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: $hh-z-sticky;
  min-height: calc(192rpx + env(safe-area-inset-bottom));
  margin: 0;
  padding: 24rpx 32rpx calc(24rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.98);
  box-sizing: border-box;
}

.text-note-layout-choice {
  min-width: 0;
  flex: 1 1 auto;
  color: var(--hh-color-text-secondary);
  font-size: 26rpx;
  line-height: 40rpx;
}

.text-note-cover-actions .btn-primary {
  height: 96rpx;
  flex: 0 0 360rpx;
  line-height: 96rpx;
}

.text-note-layout-overlay {
  position: fixed;
  inset: 0;
  z-index: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  background: rgba(244, 245, 249, 0.94);
  box-sizing: border-box;
}

.text-note-layout-card {
  width: min(100%, 520rpx);
  padding: 36rpx;
  border-radius: 32rpx;
  background: #fff;
  box-shadow: 0 22rpx 70rpx rgba(34, 53, 46, 0.12);
  text-align: center;
  box-sizing: border-box;
}

.text-note-layout-skeleton {
  aspect-ratio: 370 / 498;
  margin-bottom: 28rpx;
  padding: 84rpx 48rpx;
  display: flex;
  flex-direction: column;
  gap: 26rpx;
  border-radius: 24rpx;
  background: linear-gradient(145deg, #f9edd9, #edf7f1);
  box-sizing: border-box;
}

.text-note-layout-skeleton__line {
  height: 18rpx;
  border-radius: 999rpx;
  background: rgba(48, 65, 58, 0.12);
  animation: text-note-layout-pulse 900ms ease-in-out infinite alternate;
}

.text-note-layout-skeleton__line--short { width: 38%; }
.text-note-layout-skeleton__line--medium { width: 72%; }

.text-note-layout-spinner {
  width: 34rpx;
  height: 34rpx;
  margin: 0 auto 18rpx;
  border: 4rpx solid rgba(65, 183, 135, 0.18);
  border-top-color: var(--hh-color-brand-primary);
  border-radius: 999rpx;
  animation: text-note-layout-spin 700ms linear infinite;
}

.text-note-layout-title,
.text-note-layout-desc {
  display: block;
}

.text-note-layout-title {
  color: var(--hh-color-text-primary);
  font-size: 30rpx;
  line-height: 44rpx;
  font-weight: $hh-font-weight-bold;
}

.text-note-layout-desc {
  margin-top: 8rpx;
  color: var(--hh-color-text-tertiary);
  font-size: 23rpx;
  line-height: 34rpx;
}

@keyframes text-note-layout-spin {
  to { transform: rotate(360deg); }
}

@keyframes text-note-layout-pulse {
  to { opacity: 0.42; }
}

.guard-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  gap: $hh-space-md;
}

.guard-title {
  font-size: $hh-font-h3;
  font-weight: $hh-font-weight-medium;
  color: var(--hh-color-text-primary);
  text-align: center;
}

.guard-desc {
  font-size: $hh-font-body;
  color: var(--hh-color-text-tertiary);
  text-align: center;
}
</style>

// Both ends use a fixed vocabulary. No field accepts arbitrary text.
export const actions = [
  'open',
  'resume',
  'hidden',
  'online',
  'offline',
  'ready',
  'connect_failed',
  'reconnect',
  'menu',
  'close',
  'settings',
  'voice',
  'about',
  'companions',
  'offline_guide',
  'offline_models',
  'mode_picker',
  'mode',
  'web_on',
  'web_off',
  'theme',
  'today',
  'new_chat',
  'open_chat',
  'chats',
  'library',
  'saved',
  'share',
  'copy',
  'bookmark',
  'report',
  'clear',
  'link',
  'control',
  'change',
  'submit',
  'draft',
  'stop',
  'sources',
  'answer',
  'guide',
  'sources_only',
  'no_answer',
  'timeout',
  'interrupted',
  'export',
  'export_ready',
  'export_failed',
  'provider_failure',
  'error',
  'rejection',
  'render_error',
  'render_recovery',
  'asset_error',
  'page_load',
  'slow_interaction',
] as const
export const durations = ['under_1s', '1_5s', '5_15s', '15_30s', '30_60s', 'over_60s'] as const
export const volumes = ['1_5', '6_20', '21_100', 'over_100'] as const
export const modes = ['ai', 'agent', 'deep', 'offline'] as const
export const faults = [
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'NetworkError',
  'QuotaExceededError',
  'AbortError',
  'Other',
] as const
export const platforms = ['ios', 'android', 'other'] as const
export type QAEvent = {
  type: (typeof actions)[number]
  duration?: (typeof durations)[number]
  volume?: (typeof volumes)[number]
  mode?: (typeof modes)[number]
  fault?: (typeof faults)[number]
}

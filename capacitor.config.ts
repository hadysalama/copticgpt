import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.hadysalama.copticgpt',
  appName: 'CopticGPT',
  webDir: 'dist',
  // The bridge carries private documents, local page data and shared text.
  loggingBehavior: 'none',
  backgroundColor: '#fdfaf4',
}
export default config

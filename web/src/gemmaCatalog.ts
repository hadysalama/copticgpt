// The base model's inputs and context are distinct from the PWA's text-only runtime.
// All pinned files are public. Sizes and SHA-256 values come from the corresponding
// Hugging Face LFS metadata. Check CORS, magic bytes and model metadata again on updates.
export interface GemmaModel {
  id: string
  name: string
  description: string
  modalities: string[]
  card: string
  variants: GemmaVariant[]
  // These files are for comparison only. Never add them to the browser download list.
  references?: GemmaVariant[]
}

export interface GemmaVariant {
  name: string
  note?: string
  format: 'gguf' | 'litertlm'
  publisher: string
  provenance: 'google' | 'community'
  target: 'cpu' | 'webgpu' | 'native'
  url: string
  repo: string
  revision: string
  file: string
  size: number
  hash: string
  source: string
  vision: boolean
  gated?: boolean
  compatibility?: string
}

export const gemmaSources = {
  family: 'https://gemma.ai/get-started/',
  pocketPalIos: 'https://github.com/a-ghorbani/pocketpal-device-rules/blob/main/rules.ios.json',
  liteRT: 'https://developers.google.com/edge/litert-lm/js',
  gguf: 'https://github.com/ngxson/wllama',
}

function release(repo: string, revision: string, publisher: string) {
  const page = 'https://huggingface.co/' + repo
  return (
    name: string,
    file: string,
    size: number,
    hash: string,
    target: GemmaVariant['target'],
    note: string,
    vision = false,
  ): GemmaVariant => {
    const format = file.endsWith('.gguf') ? 'gguf' : 'litertlm'
    return {
      name,
      file,
      size,
      hash,
      target,
      note,
      vision,
      repo,
      revision,
      publisher,
      format,
      provenance: publisher === 'Google' ? 'google' : 'community',
      gated: false,
      url: page + '/resolve/' + revision + '/' + file,
      source: page + '/blob/' + revision + '/' + file,
      compatibility: target === 'native' ? page : format === 'gguf' ? gemmaSources.gguf : gemmaSources.liteRT,
    }
  }
}

const unslothE2B = release(
  'unsloth/gemma-4-E2B-it-GGUF',
  '0314792d7f1f7e229411f620751375812bb9faf2',
  'Unsloth',
)
const unslothE2BQat = release(
  'unsloth/gemma-4-E2B-it-qat-GGUF',
  '66a399f68ddd113b06dff02fca9523e55465d11d',
  'Unsloth',
)
const googleE2B = release(
  'google/gemma-4-E2B-it-qat-q4_0-gguf',
  '675cff42a74c774d6cb76f76d8eacb49b48c9b93',
  'Google',
)
const liteRTE2B = release(
  'litert-community/gemma-4-E2B-it-litert-lm',
  'c6a1202a829ddd234650c1adaebfa7215c935c8b',
  'LiteRT Community',
)

const unslothE4BQat = release(
  'unsloth/gemma-4-E4B-it-qat-GGUF',
  '8c5a9e4fd5482e2be20fe0bf013b4c262a8f4265',
  'Unsloth',
)
const unslothE4B = release(
  'unsloth/gemma-4-E4B-it-GGUF',
  'bfc15c382204943c3a8fff0c750b94ae2364d7a3',
  'Unsloth',
)
const liteRTE4B = release(
  'litert-community/gemma-4-E4B-it-litert-lm',
  'b36a48015f01c40eb6f973fc4dd3b7e67d1f734e',
  'LiteRT Community',
)
const googleE4B = release(
  'google/gemma-4-E4B-it-qat-q4_0-gguf',
  '4b4a2c1d584be7264f87aac328a1bc739ce81b6c',
  'Google',
)

const google12B = release(
  'google/gemma-4-12B-it-qat-q4_0-gguf',
  '29d097773436b69ff9feafd636ab4cf873786537',
  'Google',
)
const liteRT12B = release(
  'litert-community/gemma-4-12B-it-litert-lm',
  '605165c0f60f56592983fdf2a4a46af608ff37a0',
  'LiteRT Community',
)
const unsloth12B = release(
  'unsloth/gemma-4-12b-it-GGUF',
  'fc034cfff751157913579611efad8462ac1be606',
  'Unsloth',
)

const google26BA4B = release(
  'google/gemma-4-26B-A4B-it-qat-q4_0-gguf',
  'd1c082be9cf3c8a514acf63b8761f4b41935842e',
  'Google',
)
const liteRT26BA4B = release(
  'litert-community/gemma-4-26B-A4B-it-litert-lm',
  '788bd329d7d49457da2750fc83897fb99abce641',
  'LiteRT Community',
)

const google31B = release(
  'google/gemma-4-31B-it-qat-q4_0-gguf',
  '59dde24573e7e61570dba08b18a2e1fe246955ed',
  'Google',
)
const liteRT31B = release(
  'litert-community/gemma-4-31B-it-litert-lm',
  '186f98b1433bff6a2e53acc57cd76a6531821d23',
  'LiteRT Community',
)

export const gemmaCatalog: GemmaModel[] = [
  {
    id: 'gemma-4-e2b',
    name: 'Gemma 4 E2B',
    description:
      '128K context. Compact model for high-memory phones and computers. PocketPal adds a separate vision file to its 4.09 GB package.',
    modalities: ['text', 'image', 'audio', 'video'],
    card: 'https://huggingface.co/google/gemma-4-E2B-it',
    variants: [
      unslothE2B(
        'Gemma 4 E2B · Q3_K_S',
        'gemma-4-E2B-it-Q3_K_S.gguf',
        2445652064,
        '80d155f647d3a896669b1d1605b494b97ee9dbd1dcafd27957394134c280d270',
        'cpu',
        'Compact CPU model for text chat.',
      ),
      unslothE2B(
        'Gemma 4 E2B · Q4_K_M',
        'gemma-4-E2B-it-Q4_K_M.gguf',
        3106738272,
        '740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8',
        'cpu',
        'PocketPal language weights. Vision requires a separate projector.',
      ),
      unslothE2BQat(
        'Gemma 4 E2B · QAT UD-Q2_K_XL',
        'gemma-4-E2B-it-qat-UD-Q2_K_XL.gguf',
        2186186784,
        '0a5bbc20f91f92da96ab4870fa71b356c45b8500a7b8b9c3e0eb48359b72da28',
        'cpu',
        'Smallest listed GGUF. Heavy compression can reduce quality.',
      ),
      unslothE2B(
        'Gemma 4 E2B · UD-IQ2_M',
        'gemma-4-E2B-it-UD-IQ2_M.gguf',
        2290860128,
        '3d95ada2a122c9c0b42803317239b64b262ac9226a307ff895b3d87eec0c2acd',
        'cpu',
        'Experimental low-bit conversion. Quality may vary.',
      ),
      googleE2B(
        'Gemma 4 E2B · QAT Q4_0',
        'gemma-4-E2B_q4_0-it.gguf',
        3349516256,
        'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
        'cpu',
        'Google quantization-aware checkpoint for text chat.',
      ),
      liteRTE2B(
        'Gemma 4 E2B · LiteRT GPU',
        'gemma-4-E2B-it-gpu.litertlm',
        2386877044,
        '3128b3d7ac7f261fce24d69fb25f1c6138be9abda54f54d6693c759564121396',
        'webgpu',
        'Experimental WebGPU build from the LiteRT-LM JavaScript guide.',
      ),
      liteRTE2B(
        'Gemma 4 E2B · LiteRT Web',
        'gemma-4-E2B-it-web.litertlm',
        2008432640,
        '3a08e8d94e23b814ae5414469c370c503813949acb8ceaa17e4ebf8a35af35b5',
        'webgpu',
        'Experimental web build. Requires compatible WebGPU.',
      ),
    ],
    references: [
      unslothE2B(
        'Gemma 4 E2B · Vision F16',
        'mmproj-F16.gguf',
        985654080,
        '140be8d7849741f88c50757d529b84373ee8e27052cc2236855b537f4a8215fa',
        'native',
        'PocketPal vision projector. Requires matching language weights.',
        true,
      ),
      liteRTE2B(
        'Gemma 4 E2B · LiteRT Native',
        'gemma-4-E2B-it.litertlm',
        2481831936,
        '3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415',
        'native',
        'Native LiteRT-LM package for comparison.',
        true,
      ),
    ],
  },
  {
    id: 'gemma-4-e4b',
    name: 'Gemma 4 E4B',
    description: '128K context. Larger mobile model. Allow extra memory for inference, especially in Safari.',
    modalities: ['text', 'image', 'audio', 'video'],
    card: 'https://huggingface.co/google/gemma-4-E4B-it',
    variants: [
      unslothE4BQat(
        'Gemma 4 E4B · QAT UD-Q2_K_XL',
        'gemma-4-E4B-it-qat-UD-Q2_K_XL.gguf',
        3219532192,
        '79dde517866cfbb5c00230b530de17910fc7fc78f8827554d0e14281ce5faf03',
        'cpu',
        'Smallest listed GGUF. Heavy compression can reduce quality.',
      ),
      unslothE4B(
        'Gemma 4 E4B · UD-IQ2_M',
        'gemma-4-E4B-it-UD-IQ2_M.gguf',
        3545083008,
        'ae7c1bd7867d2037c3d5b281c151319380a00f9f9f8de2cc8b507aef5d6a31b9',
        'cpu',
        'Experimental low-bit conversion. Quality may vary.',
      ),
      unslothE4B(
        'Gemma 4 E4B · Q3_K_S',
        'gemma-4-E4B-it-Q3_K_S.gguf',
        3862379648,
        'fe6e02cdcd5f3287b4ac146ea68ea2c73363bf935159aa254a9d280a4ffe31aa',
        'cpu',
        'Compact CPU model for text chat.',
      ),
      liteRTE4B(
        'Gemma 4 E4B · LiteRT GPU',
        'gemma-4-E4B-it-gpu.litertlm',
        3357796980,
        '06ae3ca30bb4d7f98b4a34444cf67d31ce822d71af91de7ad5b3f808d4508e2a',
        'webgpu',
        'Experimental WebGPU build from the LiteRT-LM JavaScript guide.',
      ),
      liteRTE4B(
        'Gemma 4 E4B · LiteRT Web',
        'gemma-4-E4B-it-web.litertlm',
        2969059328,
        '3904d826d5dddd25ea173e85204caec09e68ba038116e9b992b69cbdc94f57a0',
        'webgpu',
        'Experimental web build. Requires compatible WebGPU.',
      ),
    ],
    references: [
      unslothE4B(
        'Gemma 4 E4B · Q4_K_M',
        'gemma-4-E4B-it-Q4_K_M.gguf',
        4977171584,
        '85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87',
        'cpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      unslothE4B(
        'Gemma 4 E4B · Vision F16',
        'mmproj-F16.gguf',
        990372672,
        'ddf46c21d7078e95338cfc22306b19b276a29a5ad089023449dd54d4b6170a51',
        'native',
        'PocketPal vision projector. Requires matching language weights.',
        true,
      ),
      googleE4B(
        'Gemma 4 E4B · QAT Q4_0',
        'gemma-4-E4B_q4_0-it.gguf',
        5154941280,
        '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee',
        'cpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      liteRTE4B(
        'Gemma 4 E4B · LiteRT Native',
        'gemma-4-E4B-it.litertlm',
        3486040064,
        '5fe10535721076d52470ace26f54952b1648fbbaf5e56f707e5432a74dc5bd1d',
        'native',
        'Native LiteRT-LM package for comparison.',
        true,
      ),
    ],
  },
  {
    id: 'gemma-4-12b',
    name: 'Gemma 4 12B',
    description:
      '256K context. Unified multimodal model. Even the smallest listed GGUF leaves too little room for the browser runtime.',
    modalities: ['text', 'image', 'audio', 'video'],
    card: 'https://huggingface.co/google/gemma-4-12B-it',
    variants: [],
    references: [
      google12B(
        'Gemma 4 12B · QAT Q4_0',
        'gemma-4-12b-it-qat-q4_0.gguf',
        6975879296,
        '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b',
        'cpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      liteRT12B(
        'Gemma 4 12B · LiteRT Web',
        'gemma-4-12B-it-web.litertlm',
        5986074624,
        'd37f9392b4f093b470b50b72624c9a752cc0b288ed549b769037cbbd04024449',
        'webgpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      unsloth12B(
        'Gemma 4 12B · UD-IQ2_M',
        'gemma-4-12b-it-UD-IQ2_M.gguf',
        4213353280,
        '4bd2461d35398dbcf5f3d5f0c9ad91cac78ae35b556e3a81f315a0cc0815ae8c',
        'cpu',
        'Requires a desktop runtime with extra memory for inference.',
      ),
    ],
  },
  {
    id: 'gemma-4-26b-a4b',
    name: 'Gemma 4 26B A4B',
    description:
      '256K context. About 4B parameters are active at a time. The full mixture of experts exceeds the browser memory budget.',
    modalities: ['text', 'image', 'video'],
    card: 'https://huggingface.co/google/gemma-4-26B-A4B-it',
    variants: [],
    references: [
      google26BA4B(
        'Gemma 4 26B A4B · QAT Q4_0',
        'gemma-4-26B_q4_0-it.gguf',
        14439363584,
        '3eca3b8f6d7baf218a7dd6bba5fb59a56ee25fe2d567b6f5f589b4f697eca51d',
        'cpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      liteRT26BA4B(
        'Gemma 4 26B A4B · LiteRT Web',
        'gemma-4-26B-A4B-it-web.litertlm',
        15786524672,
        '4523b2de695a7f22dc675b716253ba9a8512ca9f4852fb6a682fe4c2eb859c16',
        'webgpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
    ],
  },
  {
    id: 'gemma-4-31b',
    name: 'Gemma 4 31B',
    description:
      '256K context. Dense model for workstations and servers. Its weights exceed the browser memory budget.',
    modalities: ['text', 'image', 'video'],
    card: 'https://huggingface.co/google/gemma-4-31B-it',
    variants: [],
    references: [
      google31B(
        'Gemma 4 31B · QAT Q4_0',
        'gemma-4-31B_q4_0-it.gguf',
        17651001568,
        '179cfb99212709597eae5929112cfca677e1bbf566178b479ae1da0c4772874b',
        'cpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
      liteRT31B(
        'Gemma 4 31B · LiteRT Web',
        'gemma-4-31B-it-web.litertlm',
        19217989632,
        '5131b21f70265632e7545abe21dc6b52ff6a690779033eef48d368957374035b',
        'webgpu',
        'Exceeds the 4 GiB browser file limit.',
      ),
    ],
  },
]

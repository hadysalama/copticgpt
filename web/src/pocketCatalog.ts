import type { GemmaModel } from './gemmaCatalog.ts'

// From https://github.com/a-ghorbani/pocketpal-device-rules (Android and iOS v2)
// plus the earlier Spark-X2.5 and Bonsai 8B models. The pinned Hugging Face
// revisions, LFS checksums and sizes matched HEAD and GGUF range checks on 2026-12-25.
// Modalities describe the source model. A standalone GGUF has no vision projector.
function gguf(
  name: string,
  repo: string,
  revision: string,
  file: string,
  size: number,
  hash: string,
): GemmaModel['variants'][number] {
  const base = 'https://huggingface.co/' + repo
  const path = revision + '/' + file
  const native = size >= 3_200_000_000
  return {
    name,
    format: 'gguf',
    publisher: repo.split('/')[0],
    provenance: 'community',
    target: native ? 'native' : 'cpu',
    gated: false,
    compatibility: native ? base : 'https://github.com/ngxson/wllama',
    note: native
      ? 'Exceeds the browser download limit. Requires a separate native runtime.'
      : size > 2_000_000_000
        ? 'Large file. Allow extra working memory for setup and generation.'
        : 'Text chat on the device CPU.',
    url: base + '/resolve/' + path,
    repo,
    revision,
    file,
    size,
    hash,
    source: base + '/blob/' + path,
    vision: false,
  }
}

export const pocketCatalog: GemmaModel[] = [
  {
    id: 'qwen3.5-4b',
    name: 'Qwen3.5 4B',
    description: 'Multilingual Qwen model for devices with more memory. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/Qwen/Qwen3.5-4B',
    variants: [
      gguf(
        'Q4_0',
        'unsloth/Qwen3.5-4B-GGUF',
        'e87f176479d0855a907a41277aca2f8ee7a09523',
        'Qwen3.5-4B-Q4_0.gguf',
        2583221408,
        '298fcb5fe7a77ccc79745ae24751560c5ac56874caff4bb39b1f2055bd72b8bb',
      ),
      gguf(
        'Q4_K_M',
        'unsloth/Qwen3.5-4B-GGUF',
        'e87f176479d0855a907a41277aca2f8ee7a09523',
        'Qwen3.5-4B-Q4_K_M.gguf',
        2740937888,
        '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
      ),
    ],
  },
  {
    id: 'ministral-3-3b',
    name: 'Ministral 3 3B',
    description: 'Mistral’s instruction model supports Arabic and English. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-BF16',
    variants: [
      gguf(
        'Q4_0',
        'bartowski/mistralai_Ministral-3-3B-Instruct-2512-GGUF',
        '0a9035302dea19872c96076896304552890a73c2',
        'mistralai_Ministral-3-3B-Instruct-2512-Q4_0.gguf',
        2046375904,
        'c2993f4b86ddcae94031b2e384169889ceecd51b148ceda30c0f826fcce721c8',
      ),
      gguf(
        'Q4_K_M',
        'bartowski/mistralai_Ministral-3-3B-Instruct-2512-GGUF',
        '0a9035302dea19872c96076896304552890a73c2',
        'mistralai_Ministral-3-3B-Instruct-2512-Q4_K_M.gguf',
        2146498528,
        'fec9d28c7f8dab7c6857d54b56c8264cce57d6f6d9003bd4110f6457f071c65a',
      ),
    ],
  },
  {
    id: 'bonsai-8b',
    name: 'Bonsai 8B',
    description: 'PrismML’s 1-bit text model. The small file still needs extra memory to run.',
    modalities: ['text'],
    card: 'https://huggingface.co/prism-ml/Bonsai-8B-gguf',
    variants: [
      gguf(
        'Q1_0',
        'prism-ml/Bonsai-8B-gguf',
        '48516770dd04643643e9f9019a2a349cf26c5dbd',
        'Bonsai-8B-Q1_0.gguf',
        1158654496,
        '284a335aa3fb2ced3b1b01fcb40b08aa783e3b70832767f0dd2e3fdfa134bd54',
      ),
    ],
  },
  {
    id: 'spark-x2.5-1.7b',
    name: 'Spark-X2.5 1.7B',
    description: 'Earlier Spark release for English and Chinese text.',
    modalities: ['text'],
    card: 'https://huggingface.co/XHToken/Spark-X2.5-1.7B',
    variants: [
      gguf(
        'Q4_K_M',
        'XHToken/Spark-X2.5-1.7B-GGUF',
        '10fda371165001fdf5278b26495dea0257a06457',
        'Spark-X2.5-1.7B-Q4_K_M.gguf',
        1107457856,
        '902bde2522394954ac17821b3e5fd0df02defbc6944f122253f2580acf0503f4',
      ),
    ],
  },
  {
    id: 'spark-x2.6-1.7b',
    name: 'Spark-X2.6 1.7B',
    description: 'English and Chinese text model. This release has a larger download than X2.5.',
    modalities: ['text'],
    card: 'https://huggingface.co/XHToken/Spark-X2.6-1.7B',
    variants: [
      gguf(
        'Q4_K_M',
        'XHToken/Spark-X2.6-1.7B-GGUF',
        '547ea7e236a6021ff027eab8e393f1bc38b6de81',
        'Spark-X2.6-1.7B-Q4_K_M.gguf',
        1768720512,
        '7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7',
      ),
    ],
  },
  {
    id: 'gemma-3-4b',
    name: 'Gemma 3 4B',
    description:
      'Google’s instruction model. The community downloads handle text only and are subject to the Gemma terms.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/google/gemma-3-4b-it',
    variants: [
      gguf(
        'Q4_0',
        'unsloth/gemma-3-4b-it-GGUF',
        '5a3566e716d80f709ed7b79817eaf7733d2a1fce',
        'gemma-3-4b-it-Q4_0.gguf',
        2370065536,
        'a3aa2db653fc95923d76e5d9039861d56f10dfb3c906afe6bcf8f72340ef2cbf',
      ),
      gguf(
        'Q4_K_M',
        'ggml-org/gemma-3-4b-it-GGUF',
        'd0976223747697cb51e056d85c532013931fe52e',
        'gemma-3-4b-it-Q4_K_M.gguf',
        2489757856,
        '882e8d2db44dc554fb0ea5077cb7e4bc49e7342a1f0da57901c0802ea21a0863',
      ),
    ],
  },
  {
    id: 'lfm3-vl-2b',
    name: 'LFM3-VL 2B',
    description:
      'Liquid AI’s multimodal model with Arabic support. This download handles text only. LFM 1.0 license.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/LiquidAI/LFM3-VL-2B',
    variants: [
      gguf(
        'QAD-Q4_0',
        'LiquidAI/LFM3-VL-2B-GGUF',
        '1add221a5ea6c047fcf1eaaf2d247939d7cf8849',
        'LFM3-VL-2B-QAD-Q4_0.gguf',
        1049615648,
        '621c455376cb96a20891697deb9975c6fb47dd5ea98ed3ad1f3b7e8f24f0b1e6',
      ),
    ],
  },
  {
    id: 'lfm3-1.7b',
    name: 'LFM3 1.7B',
    description: 'Compact multilingual text model with Arabic support. LFM 1.0 license.',
    modalities: ['text'],
    card: 'https://huggingface.co/LiquidAI/LFM3-1.7B',
    variants: [
      gguf(
        'QAD-Q4_0',
        'LiquidAI/LFM3-1.7B-GGUF',
        'cd0c74c575b5c416f3011b5b4c298077f26ca8c2',
        'LFM3-1.7B-QAD-Q4_0.gguf',
        1049615680,
        '43a7d09a0e9cba91b63eb7052488b9564569bddfd65754d2e426465e572a7452',
      ),
    ],
  },
  {
    id: 'tiny-aya-global',
    name: 'Tiny Aya Global 3.35B',
    description: 'Multilingual text including Arabic. Noncommercial use only under CC BY-NC 4.0.',
    modalities: ['text'],
    card: 'https://huggingface.co/CohereLabs/tiny-aya-global',
    variants: [
      gguf(
        'Q4_0',
        'CohereLabs/tiny-aya-global-GGUF',
        'a602ea7eeec3a4ad6f77a1b8cf6a53512824922b',
        'tiny-aya-global-q4_0.gguf',
        2034490976,
        '18e68eca99e8ce021aaca47bf5cd6a40adafd07d322b8ee9863fb3ba213394d7',
      ),
      gguf(
        'Q4_K_M',
        'CohereLabs/tiny-aya-global-GGUF',
        'a602ea7eeec3a4ad6f77a1b8cf6a53512824922b',
        'tiny-aya-global-q4_k_m.gguf',
        2143977056,
        'd01d995272af305b2b843efcff8a10cf9869cf53e764cb72b0e91b777484570a',
      ),
    ],
  },
  {
    id: 'granite-4.2-3b',
    name: 'Granite 4.2 3B',
    description: 'IBM’s multilingual text model supports Arabic and English.',
    modalities: ['text'],
    card: 'https://huggingface.co/ibm-granite/granite-4.2-3b',
    variants: [
      gguf(
        'Q4_0',
        'ibm-granite/granite-4.2-3b-GGUF',
        'c40945d71cd90f249a56985e8155551a9188dc30',
        'granite-4.2-3b-Q4_0.gguf',
        2129118752,
        'd34a4a7c0b230d3f544eca502beb7e04efc3a0ebd59e2f2df50058f23cc20711',
      ),
      gguf(
        'Q4_K_M',
        'ibm-granite/granite-4.2-3b-GGUF',
        'c40945d71cd90f249a56985e8155551a9188dc30',
        'granite-4.2-3b-Q4_K_M.gguf',
        2244011552,
        'e0406663965846ae22a403456eb826ccce5f450840491f71952f18a7cb78e7d5',
      ),
    ],
  },
  {
    id: 'ternary-bonsai-2-4b',
    name: 'Ternary Bonsai 2 4B',
    description: 'PrismML’s ternary model based on Qwen3.5. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf',
    variants: [
      gguf(
        'Q2_0',
        'prism-ml/Ternary-Bonsai-2-4B-gguf',
        '50ebba61be85e5be07e8083db468ace0fc1bac43',
        'Ternary-Bonsai-2-4B-Q2_0.gguf',
        1212103520,
        '64a5183b44921bdb5ac4a6f5f92007821d6ebe5c66997d3c147fd214ab9433d4',
      ),
    ],
  },
  {
    id: 'lfm2.5-350m',
    name: 'LFM2.5 350M',
    description: 'Small text model for short questions in English or Arabic. LFM 1.0 license.',
    modalities: ['text'],
    card: 'https://huggingface.co/LiquidAI/LFM2.5-350M',
    variants: [
      gguf(
        'Q4_K_M',
        'LiquidAI/LFM2.5-350M-GGUF',
        '657e078c94084481950a2d555a941481f715536b',
        'LFM2.5-350M-Q4_K_M.gguf',
        229312224,
        '7e6f72643caafc9a68256686638c4d7916f2cec76d1df478d4c3ddcd95a6aed4',
      ),
    ],
  },
  {
    id: 'lfm2.5-vl-450m',
    name: 'LFM2.5-VL 450M',
    description: 'Small Liquid AI model. This download handles text only. LFM 1.0 license.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/LiquidAI/LFM2.5-VL-450M',
    variants: [
      gguf(
        'Q4_K_M',
        'LiquidAI/LFM2.5-VL-450M-GGUF',
        '1abed04b6fe71314d8c446a1371c03d7c332266d',
        'LFM2.5-VL-450M-Q4_K_M.gguf',
        229313568,
        '1093f1331319199bbcacdbd7ecc9aa6e5678db6b55073948d0f508be90c8ab68',
      ),
    ],
  },
  {
    id: 'bonsai-1.7b',
    name: 'Bonsai 1.7B',
    description: 'Compact 1-bit text model from PrismML.',
    modalities: ['text'],
    card: 'https://huggingface.co/prism-ml/Bonsai-1.7B-gguf',
    variants: [
      gguf(
        'Q1_0',
        'prism-ml/Bonsai-1.7B-gguf',
        '210a9e99f79cb184909d49595906526eb2b3dd9a',
        'Bonsai-1.7B-Q1_0.gguf',
        248302272,
        '3d7c6c90dd98717a203adb22d5eacd2581850e40aa5327e144b97766cae5f7e3',
      ),
    ],
  },
  {
    id: 'qwen3.5-0.8b',
    name: 'Qwen3.5 0.8B',
    description: 'Smaller multilingual Qwen model. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/Qwen/Qwen3.5-0.8B',
    variants: [
      gguf(
        'Q4_K_M',
        'unsloth/Qwen3.5-0.8B-GGUF',
        '6ab461498e2023f6e3c1baea90a8f0fe38ab64d0',
        'Qwen3.5-0.8B-Q4_K_M.gguf',
        532517120,
        'bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517',
      ),
    ],
  },
  {
    id: 'ternary-bonsai-2-2b',
    name: 'Ternary Bonsai 2 2B',
    description: 'Smaller ternary model based on Qwen3.5. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf',
    variants: [
      gguf(
        'Q2_0',
        'prism-ml/Ternary-Bonsai-2-2B-gguf',
        'a6032a5089ac27e96be3a80c7b42d1ad0bd89887',
        'Ternary-Bonsai-2-2B-Q2_0.gguf',
        546689504,
        'c2893fa6f951daee8b7263d5f49b455e57989ef56417a22125b03566dc560650',
      ),
    ],
  },
  {
    id: 'qwen3.5-2b',
    name: 'Qwen3.5 2B',
    description: 'Multilingual Qwen model between the 0.8B and 4B options. This download handles text only.',
    modalities: ['text', 'image'],
    card: 'https://huggingface.co/Qwen/Qwen3.5-2B',
    variants: [
      gguf(
        'Q4_K_M',
        'unsloth/Qwen3.5-2B-GGUF',
        'f6d5376be1edb4d416d56da11e5397a961aca8ae',
        'Qwen3.5-2B-Q4_K_M.gguf',
        1280835840,
        'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
      ),
    ],
  },
  {
    id: 'lfm2.5-2.6b',
    name: 'LFM2.5 2.6B',
    description: 'Liquid AI text model with Arabic and English support. LFM 1.0 license.',
    modalities: ['text'],
    card: 'https://huggingface.co/LiquidAI/LFM2.5-2.6B',
    variants: [
      gguf(
        'QAD-Q4_0',
        'LiquidAI/LFM2.5-2.6B-GGUF',
        'e7caca5d835a3901a8e0d63e94009429bafafdfc',
        'LFM2.5-2.6B-QAD-Q4_0.gguf',
        1593894944,
        'a247afd6414918eac8e520a9e6137dc271235461ecbe1180462221d5b8d40b03',
      ),
      gguf(
        'Q4_K_M',
        'LiquidAI/LFM2.5-2.6B-GGUF',
        'e7caca5d835a3901a8e0d63e94009429bafafdfc',
        'LFM2.5-2.6B-Q4_K_M.gguf',
        1674455040,
        '02a8b7e17487d326e46d68ce0ba24211e1b80a14c4cd0597fa73c1cd697f52ed',
      ),
    ],
  },
  {
    id: 'smollm3-3b',
    name: 'SmolLM3 3B',
    description: 'Hugging Face text model with Arabic and English support.',
    modalities: ['text'],
    card: 'https://huggingface.co/HuggingFaceTB/SmolLM3-3B',
    variants: [
      gguf(
        'Q4_0',
        'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF',
        '86b3536ed1ca0dcb4716745642db4e6804bf3d32',
        'HuggingFaceTB_SmolLM3-3B-Q4_0.gguf',
        1811455808,
        '1e0e56d458e6b6d5ea18d0e5fe598cca252450308f1648afab49984fceae47da',
      ),
      gguf(
        'Q4_K_M',
        'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF',
        '86b3536ed1ca0dcb4716745642db4e6804bf3d32',
        'HuggingFaceTB_SmolLM3-3B-Q4_K_M.gguf',
        1915305792,
        '519732558d5fa7420ab058e1b776dcfe73da78013c2fe59c7ca43c325ef89132',
      ),
    ],
  },
  {
    id: 'phi-4-mini-instruct',
    name: 'Phi-4 Mini',
    description: 'Microsoft’s multilingual instruction model for text.',
    modalities: ['text'],
    card: 'https://huggingface.co/microsoft/Phi-4-mini-instruct',
    variants: [
      gguf(
        'Q4_0',
        'bartowski/microsoft_Phi-4-mini-instruct-GGUF',
        '7ff82c2aaa4dde30121698a973765f39be5288c0',
        'microsoft_Phi-4-mini-instruct-Q4_0.gguf',
        2331442560,
        '2124412a2d3410dd05c5d01796457283812210633165a2a86c909f815971518e',
      ),
    ],
  },
  {
    id: 'spark-x2.6-4b',
    name: 'Spark-X2.6 4B',
    description: 'Larger Spark model for English and Chinese. Use a compatible native runtime.',
    modalities: ['text'],
    card: 'https://huggingface.co/XHToken/Spark-X2.6-4B',
    variants: [],
    references: [
      gguf(
        'Q4_K_M',
        'XHToken/Spark-X2.6-4B-GGUF',
        '0a9d1b456a1d36262a7f2bf2196ca9458ce5b314',
        'Spark-X2.6-4B-Q4_K_M.gguf',
        3543441312,
        '91cb2811aebb47ac916aa619d27d4cdd7f4143106b7917accb8ead4cd7f5cbd9',
      ),
    ],
  },
  {
    id: 'lfm2.5-8b-a1b',
    name: 'LFM2.5 8B-A1B',
    description: 'Liquid AI mixture of experts model. Requires a native runtime. LFM 1.0 license.',
    modalities: ['text'],
    card: 'https://huggingface.co/LiquidAI/LFM2.5-8B-A1B',
    variants: [],
    references: [
      gguf(
        'Q4_0',
        'LiquidAI/LFM2.5-8B-A1B-GGUF',
        '49c14831707011e64d70b2ebd8462ba08d608434',
        'LFM2.5-8B-A1B-Q4_0.gguf',
        4844678368,
        '48ed1465d761311b2fd57b7fb46cf969a20b3a8281945b04e10f52bd1609e715',
      ),
      gguf(
        'Q4_K_M',
        'LiquidAI/LFM2.5-8B-A1B-GGUF',
        '49c14831707011e64d70b2ebd8462ba08d608434',
        'LFM2.5-8B-A1B-Q4_K_M.gguf',
        5155564768,
        '4923ec14f06b968b74d663e5949867d2d9c3bf13a20b8be1a9f9af39989b2bb0',
      ),
    ],
  },
  {
    id: 'ling-3.0-tiny',
    name: 'Ling 3.0 Tiny (8B-A1B)',
    description: 'Mixture of experts text model. Requires a native runtime.',
    modalities: ['text'],
    card: 'https://huggingface.co/inclusionAI/Ling-3.0-tiny',
    variants: [],
    references: [
      gguf(
        'Q4_0',
        'bartowski/Ling-3.0-tiny-GGUF',
        'ea072726af0d2e8ba325b2f90fc0efa762105a91',
        'Ling-3.0-tiny-Q4_0.gguf',
        4623917248,
        'c1a548fd60cfb5a46d6e5fd7635224dec473664c9320a656132106bf7ce23cfb',
      ),
    ],
  },
]

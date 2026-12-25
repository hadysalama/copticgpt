import { gemmaCatalog, type GemmaModel } from './gemmaCatalog.ts'
import { pocketCatalog } from './pocketCatalog.ts'
import { bundledRuntime } from './modelAssets.ts'

export type CatalogEntry = {
  name: string
  note: string
  repo: string
  revision: string
  file: string
  size: number
  hash: string
  family?: GemmaModel
  source?: string
  lite?: boolean
}
// Downloads are immutable. Updating the allowlist requires checking each conversion's
// file size, LFS SHA-256, license, architecture and embedded chat template.
const starterModels: CatalogEntry[] = [
  {
    name: 'Qwen3 0.6B',
    note: 'Multilingual · Default',
    repo: 'unsloth/Qwen3-0.6B-GGUF',
    revision: '50968a4468ef4233ed78cd7c3de230dd1d61a56b',
    file: 'Qwen3-0.6B-Q4_K_M.gguf',
    size: 396705472,
    hash: 'ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a',
  },
  {
    name: 'SmolLM2 135M Instruct',
    note: 'Experimental · English only · Often unreliable',
    repo: 'bartowski/SmolLM2-135M-Instruct-GGUF',
    revision: '09816acd5d99df7be770d85ea30822623dab342c',
    file: 'SmolLM2-135M-Instruct-Q4_K_M.gguf',
    size: 105454432,
    hash: '2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d',
  },
  {
    name: 'Gemma 3 270M IT',
    note: 'Experimental · Compact Google model · Can miss the question',
    repo: 'unsloth/gemma-3-270m-it-GGUF',
    revision: 'c90975dbd40c0c7b275fefaae758c3415c906238',
    file: 'gemma-3-270m-it-Q4_K_M.gguf',
    size: 253115424,
    hash: 'b1baabd6b729e4041822220d3e648e00d99cac5df86b10dffb77bcccf0688e39',
  },
  {
    name: 'Gemma 3 1B IT',
    note: 'Larger Google model · Needs more memory',
    repo: 'unsloth/gemma-3-1b-it-GGUF',
    revision: 'f0b45be0aac41bd6a100a4b5734cad5f67255bfb',
    file: 'gemma-3-1b-it-Q4_K_M.gguf',
    size: 806058272,
    hash: '8270790f3ab69fdfe860b7b64008d9a19986d8df7e407bb018184caa08798ebd',
  },
]
export const offlineFamilies = [...gemmaCatalog, ...pocketCatalog]

export const modelGroups = [
  { name: 'Small downloads', models: starterModels },
  ...offlineFamilies
    .map((family) => ({
      name: family.name,
      models: family.variants
        .filter(
          (v) =>
            v.target !== 'native' &&
            !(bundledRuntime && v.format === 'litertlm') &&
            !v.gated &&
            !v.vision &&
            v.size < 2 ** 32,
        )
        .map((variant): CatalogEntry => ({
          family,
          name: variant.name.startsWith(family.name)
            ? variant.name.replace(family.name, family.name + '-IT')
            : family.name + ' · ' + variant.name,
          note: variant.note ?? family.description,
          source: variant.source,
          repo: variant.repo,
          file: variant.file,
          hash: variant.hash,
          revision: variant.revision,
          size: variant.size,
          lite: variant.format === 'litertlm',
        })),
    }))
    .filter((g) => g.models.length),
]
export const offlineCatalog = modelGroups.flatMap((group) => group.models)
export const modelSize = (bytes: number) =>
  bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : Math.round(bytes / 1e6) + ' MB'

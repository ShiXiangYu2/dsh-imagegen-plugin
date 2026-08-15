import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'imagegen-plugin'
export const inject = ['tools']

const DEFAULT_MODEL = 'Qwen/Qwen-Image'

async function callImage(ctx, args, model) {
  const shell = ctx.get('shell')
  if (shell === undefined) {
    return { ok: false, error: 'shell service unavailable in this host.' }
  }
  const body = JSON.stringify({
    model,
    prompt: args.prompt,
    image_size: args.image_size || '1024x1024',
    num_inference_steps: args.num_inference_steps || 20,
    guidance_scale: args.guidance_scale || 7.5,
    batch_size: 1,
  })
  const spec = shell.resolve({
    command: `curl -s --max-time 120 -X POST https://api.siliconflow.cn/v1/images/generations -H "Authorization: Bearer ${process.env.SILICONFLOW_API_KEY}" -H 'Content-Type: application/json' -d @-`,
    stdin: body,
    timeoutMs: 130000,
  })
  const result = await shell.run(spec)
  if (result.exitCode !== 0) {
    return { ok: false, error: `curl failed (exit ${result.exitCode}). stderr: ${result.stderr.text}` }
  }
  try {
    const data = JSON.parse(result.stdout.text)
    if (data.images && data.images.length > 0) {
      return { ok: true, url: data.images[0].url, model }
    }
    return { ok: false, error: JSON.stringify(data) }
  } catch (e) {
    return { ok: false, error: `cannot parse response: ${result.stdout.text.slice(0, 500)}` }
  }
}

export function apply(ctx) {
  const tool = defineTool({
    name: 'generate_image',
    description: 'Generate an image from a text prompt using Qwen-Image via SiliconFlow (DeepSeek Janus-Pro-7B also available via the model parameter). Returns an image URL valid for up to 24 hours.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'The image prompt, ideally detailed (subject, style, lighting, composition).' },
      model: {
        type: 'string',
        enum: ['Qwen/Qwen-Image', 'deepseek-ai/Janus-Pro-7B', 'Kwai-Kolors/Kolors', 'Tongyi-MAI/Z-Image-Turbo'],
        description: 'Model override. Default: Qwen/Qwen-Image.',
      },
      image_size: { type: 'string', enum: ['1024x1024', '768x768', '384x384'], description: 'Output resolution. Default 1024x1024.' },
      num_inference_steps: { type: 'integer', description: 'Denoising steps, higher is slower but finer. Default 20.' },
      guidance_scale: { type: 'number', description: 'How closely to follow the prompt. Default 7.5.' },
    },
    async execute(args) {
      if (!process.env.SILICONFLOW_API_KEY) {
        return 'generate_image: SILICONFLOW_API_KEY environment variable is not set. Set it before starting dsh, e.g. SILICONFLOW_API_KEY=sk-... dsh --profile demo'
      }
      const r = await callImage(ctx, args, args.model || DEFAULT_MODEL)
      return r.ok ? `Generated image (${r.model}): ${r.url}` : `generate_image: API error: ${r.error}`
    },
  })
  ctx.tools.register(tool)
}

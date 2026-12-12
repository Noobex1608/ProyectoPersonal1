import { describe, expect, it } from 'vitest'
import {
  chatText,
  chatToGeminiBody,
  cloudflareText,
  geminiText,
  NETWORK_FAILURE_STATUS,
  shouldFallback,
  toChatResponse,
  toGeminiResponse,
} from '../../supabase/functions/_shared/aiFallback'

describe('shouldFallback', () => {
  it('cambia de proveedor ante cuota, caída o tiempo agotado', () => {
    for (const status of [NETWORK_FAILURE_STATUS, 408, 429, 500, 502, 503, 504]) {
      expect(shouldFallback(status)).toBe(true)
    }
  })

  it('no cambia cuando la respuesta fue buena o la petición estaba mal', () => {
    for (const status of [200, 400, 401, 403, 404, 413]) {
      expect(shouldFallback(status)).toBe(false)
    }
  })
})

describe('chatToGeminiBody', () => {
  it('pasa el system a systemInstruction y el asistente a model', () => {
    const body = chatToGeminiBody(
      [
        { role: 'system', content: 'Eres un tutor' },
        { role: 'user', content: 'Hola' },
        { role: 'assistant', content: '¿Qué estudias?' },
        { role: 'user', content: 'Biología' },
      ],
      0.4,
      2000,
    )
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Eres un tutor' }] })
    expect(body.contents.map(c => c.role)).toEqual(['user', 'model', 'user'])
    expect(body.contents[2]?.parts[0]?.text).toBe('Biología')
    expect(body.generationConfig).toMatchObject({ temperature: 0.4, maxOutputTokens: 2000 })
  })

  it('sin turnos de usuario envía el system como contenido', () => {
    const body = chatToGeminiBody([{ role: 'system', content: 'Solo instrucciones' }], 0.7, 100)
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'Solo instrucciones' }] }])
  })
})

describe('conversión de respuestas', () => {
  it('lee el texto de Gemini juntando sus partes', () => {
    const data = { candidates: [{ content: { parts: [{ text: 'Hola ' }, { text: 'mundo' }] } }] }
    expect(geminiText(data)).toBe('Hola mundo')
    expect(geminiText({})).toBe('')
    expect(geminiText(null)).toBe('')
  })

  it('lee el texto de Groq', () => {
    expect(chatText({ choices: [{ message: { content: 'Respuesta' } }] })).toBe('Respuesta')
    expect(chatText({ error: { message: 'rate limit' } })).toBe('')
  })

  it('las respuestas convertidas se leen igual que las originales', () => {
    expect(chatText(toChatResponse('desde Gemini', 'gemini-2.5-flash'))).toBe('desde Gemini')
    expect(geminiText(toGeminiResponse('desde Groq', 'openai/gpt-oss-120b'))).toBe('desde Groq')
  })
})

describe('cloudflareText', () => {
  it('lee el formato compatible con OpenAI', () => {
    expect(cloudflareText({ choices: [{ message: { content: 'chat' } }] })).toBe('chat')
  })

  it('lee el formato nativo de Workers AI', () => {
    expect(cloudflareText({ result: { response: 'nativo' }, success: true })).toBe('nativo')
  })

  it('lee el formato de la Responses API', () => {
    expect(cloudflareText({ output_text: 'directo' })).toBe('directo')
    const output = [
      { type: 'reasoning', content: [{ text: 'pensando' }] },
      { type: 'message', content: [{ type: 'output_text', text: 'Hola ' }, { type: 'output_text', text: 'mundo' }] },
    ]
    expect(cloudflareText({ output })).toBe('Hola mundo')
  })

  it('devuelve vacío ante errores', () => {
    expect(cloudflareText({ success: false, errors: [{ message: 'Unauthorized' }] })).toBe('')
    expect(cloudflareText(undefined)).toBe('')
  })
})

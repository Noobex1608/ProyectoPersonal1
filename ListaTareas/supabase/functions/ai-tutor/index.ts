/**
 * Edge Function: AI Tutor - Tutor personalizado con IA
 * 
 * Funcionalidades:
 * - Explica conceptos relacionados con la tarea
 * - Da tips de estudio y aprendizaje
 * - Sugiere recursos (videos, artículos)
 * - Crea flashcards automáticas
 * - Técnicas de estudio personalizadas
 * 
 * Variables de entorno requeridas:
 * - GEMINI_API_KEY: Clave API de Google Gemini
 * - SUPABASE_URL
 * - SUPABASE_SERVICE_ROLE_KEY
 * Opcionales: ALLOWED_ORIGINS, AI_DAILY_LIMIT, APP_TIMEZONE
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeadersFor, isForbiddenOrigin } from '../_shared/cors.ts';
import { consumeAIQuota, DAILY_LIMIT_MESSAGE } from '../_shared/quota.ts';

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') || '';
// gemini-1.5-flash fue retirado; el modelo se puede cambiar con el secret GEMINI_MODEL
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

interface TutorRequest {
  todo_id: string;
  user_id?: string; // ignorado: el usuario se obtiene del JWT
  action: 'explain' | 'tips' | 'resources' | 'flashcards' | 'study_techniques';
  custom_query?: string;
}

interface FlashCard {
  front: string;
  back: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

interface StudyResource {
  type: 'video' | 'article' | 'course' | 'tool';
  title: string;
  url: string;
  description: string;
  duration?: string;
}

interface TutorResponse {
  success: boolean;
  action: string;
  content?: {
    explanation?: string;
    tips?: string[];
    resources?: StudyResource[];
    flashcards?: FlashCard[];
    study_plan?: {
      technique: string;
      description: string;
      steps: string[];
      duration: string;
    };
  };
  error?: string;
}

/**
 * Llama a Google Gemini para generar contenido educativo
 */
async function generateWithGemini(prompt: string): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      // La clave va en cabecera, no en la URL (las URLs acaban en logs)
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 2048,
        }
      })
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Gemini API error: ${error}`);
  }

  const data = await response.json();
  return data.candidates[0].content.parts[0].text;
}

/**
 * Genera explicación conceptual sobre la tarea
 */
async function explainConcept(task: any): Promise<string> {
  const prompt = `
Actúa como un tutor educativo experto. La tarea del estudiante es:

Título: ${task.title}
Descripción: ${task.description || 'Sin descripción adicional'}
Categoría: ${task.category_name || 'General'}

Por favor:
1. Identifica los conceptos clave necesarios para completar esta tarea
2. Explica cada concepto de forma clara y concisa
3. Proporciona ejemplos prácticos
4. Usa un lenguaje accesible pero preciso

Responde en español de forma estructurada.
  `;

  return await generateWithGemini(prompt);
}

/**
 * Genera tips de estudio personalizados
 */
async function generateStudyTips(task: any): Promise<string[]> {
  const prompt = `
Como tutor experto, genera 5 consejos prácticos de estudio para completar esta tarea:

Título: ${task.title}
Descripción: ${task.description || 'Sin descripción'}
Prioridad: ${task.priority}
Fecha límite: ${task.due_date}

Cada consejo debe ser:
- Específico y accionable
- Adaptado al tipo de tarea
- Realista y motivador

Formato: Lista numerada del 1 al 5, sin encabezados adicionales.
Responde solo con los tips en español.
  `;

  const response = await generateWithGemini(prompt);
  // Parsear la respuesta en array
  return response
    .split('\n')
    .filter(line => line.trim().match(/^\d+\./))
    .map(line => line.replace(/^\d+\.\s*/, '').trim());
}

/**
 * Busca y sugiere recursos educativos
 */
async function suggestResources(task: any): Promise<StudyResource[]> {
  const prompt = `
Sugiere 4 recursos educativos de calidad para ayudar con esta tarea:

Título: ${task.title}
Descripción: ${task.description || 'Sin descripción'}

Para cada recurso proporciona en este formato JSON exacto:
[
  {
    "type": "video|article|course|tool",
    "title": "Título del recurso",
    "url": "URL real del recurso",
    "description": "Breve descripción",
    "duration": "tiempo estimado (solo para videos/cursos)"
  }
]

Usa recursos reales y populares en español (Khan Academy, YouTube Edu, Coursera, etc.).
Responde SOLO con el array JSON, sin texto adicional.
  `;

  const response = await generateWithGemini(prompt);
  
  try {
    // Extraer JSON de la respuesta
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error('No JSON found in response');
  } catch (error) {
    // Fallback: recursos genéricos
    return [
      {
        type: 'video',
        title: 'Khan Academy en Español',
        url: 'https://es.khanacademy.org/',
        description: 'Videos educativos gratuitos sobre múltiples temas',
        duration: 'Variable'
      },
      {
        type: 'article',
        title: 'Wikipedia en Español',
        url: 'https://es.wikipedia.org/',
        description: 'Enciclopedia libre con información detallada',
      },
      {
        type: 'tool',
        title: 'Quizlet',
        url: 'https://quizlet.com/es',
        description: 'Crea tarjetas de estudio interactivas',
      }
    ];
  }
}

/**
 * Genera flashcards para memorización
 */
async function generateFlashcards(task: any): Promise<FlashCard[]> {
  const prompt = `
Crea 6 flashcards (tarjetas de estudio) para esta tarea:

Título: ${task.title}
Descripción: ${task.description || 'Sin descripción'}

Cada flashcard debe tener:
- Pregunta/concepto en el frente
- Respuesta/explicación en el reverso
- Nivel de dificultad (easy/medium/hard)

Formato JSON exacto:
[
  {
    "front": "¿Pregunta o concepto?",
    "back": "Respuesta o explicación detallada",
    "difficulty": "easy|medium|hard"
  }
]

Responde SOLO con el array JSON, sin texto adicional.
  `;

  const response = await generateWithGemini(prompt);
  
  try {
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error('No JSON found');
  } catch (error) {
    // Fallback básico
    return [
      {
        front: `¿Qué es ${task.title}?`,
        back: `${task.description || 'Concepto a estudiar'}`,
        difficulty: 'medium'
      }
    ];
  }
}

/**
 * Genera un plan de técnicas de estudio
 */
async function generateStudyTechniques(task: any): Promise<any> {
  const prompt = `
Diseña una técnica de estudio específica para completar esta tarea:

Título: ${task.title}
Descripción: ${task.description || 'Sin descripción'}
Prioridad: ${task.priority}
Tiempo hasta vencimiento: ${task.due_date}

Proporciona:
1. Nombre de la técnica recomendada (Pomodoro, Feynman, Cornell, etc.)
2. Por qué es adecuada para esta tarea
3. Pasos específicos para aplicarla
4. Duración estimada

Formato JSON exacto:
{
  "technique": "Nombre de la técnica",
  "description": "Por qué es adecuada",
  "steps": ["Paso 1", "Paso 2", "Paso 3"],
  "duration": "X minutos/horas"
}

Responde SOLO con el objeto JSON.
  `;

  const response = await generateWithGemini(prompt);
  
  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error('No JSON found');
  } catch (error) {
    return {
      technique: 'Técnica Pomodoro',
      description: 'Ideal para mantener el foco y evitar la procrastinación',
      steps: [
        'Trabaja enfocado por 25 minutos',
        'Toma un descanso de 5 minutos',
        'Repite 4 veces',
        'Toma un descanso largo de 15-30 minutos'
      ],
      duration: '2 horas'
    };
  }
}

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method !== 'OPTIONS' && isForbiddenOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origen no permitido' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // Manejar preflight request
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Verificar configuración
    if (!GEMINI_API_KEY) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Gemini API key not configured'
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Solo permitir POST
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({
        success: false,
        error: 'Method not allowed'
      }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body: TutorRequest = await req.json();
    const { todo_id, action, custom_query } = body;

    if (!todo_id || !action) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Missing required fields: todo_id, action'
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Inicializar Supabase
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

    // El usuario se toma del JWT, NUNCA del body: con service role, confiar en
    // un user_id enviado por el cliente permitiría leer tareas de otros usuarios.
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);
    if (authError || !user) {
      return new Response(JSON.stringify({ success: false, error: 'No autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const user_id = user.id;

    // Límite diario de IA por usuario (compartido con ai-proxy y el bot de Telegram)
    const quota = await consumeAIQuota(user_id);
    if (!quota.allowed) {
      return new Response(JSON.stringify({
        success: false,
        error: DAILY_LIMIT_MESSAGE,
        code: 'daily_limit'
      }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    console.log(`🎓 AI Tutor request: ${action} for todo ${todo_id}`);

    // Obtener la tarea con categoría
    const { data: task, error: taskError } = await supabase
      .from('todos')
      .select(`
        id,
        title,
        description,
        priority,
        due_date,
        user_id,
        categories (name)
      `)
      .eq('id', todo_id)
      .eq('user_id', user_id)
      .single();

    if (taskError || !task) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Task not found or access denied'
      }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Agregar nombre de categoría al objeto task
    const taskWithCategory = {
      ...task,
      category_name: task.categories?.name || 'General'
    };

    let response: TutorResponse = {
      success: true,
      action: action,
      content: {}
    };

    // Ejecutar la acción solicitada
    switch (action) {
      case 'explain':
        const explanation = await explainConcept(taskWithCategory);
        response.content!.explanation = explanation;
        break;

      case 'tips':
        response.content!.tips = await generateStudyTips(taskWithCategory);
        break;

      case 'resources':
        response.content!.resources = await suggestResources(taskWithCategory);
        break;

      case 'flashcards':
        response.content!.flashcards = await generateFlashcards(taskWithCategory);
        break;

      case 'study_techniques':
        response.content!.study_plan = await generateStudyTechniques(taskWithCategory);
        break;

      default:
        return new Response(JSON.stringify({
          success: false,
          error: `Unknown action: ${action}`
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }

    console.log(`✅ AI Tutor response generated for action: ${action}`);

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ AI Tutor error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

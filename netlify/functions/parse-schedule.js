exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Не задан GEMINI_API_KEY в настройках Netlify' }) };
  }

  try {
    const { images, weekHint } = JSON.parse(event.body || '{}');
    if (!Array.isArray(images) || images.length === 0) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Нет изображений' }) };
    }

    const prompt = `Ты парсер расписания МГТУ им. Баумана (и других вузов).
Извлеки расписание пар с прикреплённых скриншотов и верни СТРОГО валидный JSON без markdown-обёрток.
Подсказка от пользователя по неделе: "${weekHint || 'определи сам по скринам (числитель/знаменатель)'}".

Формат ответа:
{
  "group": "Название группы если видно на скрине, иначе пустая строка",
  "chisl": [
    {
      "day": "Понедельник",
      "lessons": [
        { "time": "08:30–10:00", "name": "Математический анализ", "meta": "Семинар · 732л · Зорина И.Г." }
      ]
    }
  ],
  "znam": [
    {
      "day": "Понедельник",
      "lessons": []
    }
  ],
  "subjects": ["Математический анализ", "Информатика"],
  "teachers": [
    { "name": "Зорина И.Г.", "subject": "Математический анализ", "room": "732л", "note": "" }
  ]
}

Правила:
1. Дни недели строго: "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота". Пропускай пустые дни.
2. Если на скрине только одна неделя (например, только числитель), заполни нужный массив (chisl или znam), а второй оставь пустым [].
3. Время пиши в формате "ЧЧ:ММ–ЧЧ:ММ" (например "10:10–11:40").
4. В "subjects" собери уникальные короткие названия всех предметов (без дублей).
5. В "teachers" собери уникальных преподавателей, если их фамилии видны на скринах.`;

    const parts = [{ text: prompt }];
    for (const img of images.slice(0, 6)) {
      const cleanBase64 = img.includes(',') ? img.split(',')[1] : img;
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: cleanBase64
        }
      });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          thinkingConfig: {
            thinkingLevel: 'LOW'
          }
        }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ error: data.error?.message || 'Ошибка Gemini API' })
      };
    }

    let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    rawText = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(rawText);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(parsed)
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Ошибка обработки: ' + err.message })
    };
  }
};

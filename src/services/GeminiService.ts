import { Subject } from '../types';

export class GeminiService {
  static async parseTimetableBytes(base64Data: string, mimeType: string, apiKey: string, section: string = 'N.A.'): Promise<Subject[]> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const requestBody = {
      contents: [{
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data
            }
          },
          {
            text: `You are a timetable parser for an Indian engineering college. Extract subjects from this timetable as SEPARATE entries for each type: Lecture (L), Tutorial (T), and Practical/Lab (P) — because attendance is tracked independently for each.

The user belongs to section: ${section}.

STRICT RULES:
1. Only include entries that apply to ALL sections (UG1-E-ALL or UG1AI-ALL) OR specifically to the user's section.
2. Create a SEPARATE entry for each course code + type combination. Example: 22PHT102(L) and 22PHT102(T) are two separate entries.
3. If the same course code + type appears on multiple days, collect ALL those days into one entry — do NOT duplicate.
4. Use the course list table at the bottom to get the full subject name from the course code.
5. Append the type to the name for clarity. Example: "Modern Physics - Lecture", "Modern Physics - Tutorial", "Modern Physics - Lab".
6. Ignore Saturday, Sunday, empty slots, and sections that don't match the user's section.
7. Return ONLY a raw JSON array. No markdown, no backticks, no explanation.

Output format:
[{"name": "Modern Physics - Lecture", "code": "22PHT102-L", "teacher": "Dr. Manoj Kumar", "days": ["Monday", "Wednesday"], "time": "08:00-08:55AM"}]`
          }
        ]
      }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 65536,
        responseMimeType: 'application/json',
      }
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API Failed: ${errorText}`);
    }

    const data = await response.json();
    const parts = data.candidates[0].content.parts;
    let text = parts.map((p: any) => p.text).join('');

    // Robust extraction of JSON substring
    const firstArrayIdx = text.indexOf('[');
    const firstObjectIdx = text.indexOf('{');
    const startIdx = firstArrayIdx !== -1 && (firstObjectIdx === -1 || firstArrayIdx < firstObjectIdx) ? firstArrayIdx : firstObjectIdx;

    if (startIdx !== -1) {
      const lastIdx = text.lastIndexOf(startIdx === firstArrayIdx ? ']' : '}');
      if (lastIdx !== -1 && lastIdx > startIdx) {
        text = text.substring(startIdx, lastIdx + 1);
      }
    }

    // Clean comments
    let cleaned = text.replace(/\/\*[\s\S]*?\*\/|([^\\:]|^)\/\/.*$/gm, '$1');
    // Clean trailing commas
    cleaned = cleaned.replace(/,(\s*[\]}])/g, '$1').trim();

    // Convert single quoted keys to double quoted keys
    cleaned = cleaned.replace(/([{,]\s*)'([\w\-]+)'(\s*:)/g, '$1"$2"$3');
    // Convert unquoted keys to double quoted keys
    cleaned = cleaned.replace(/([{,]\s*)([\w\-]+)(\s*:)/g, '$1"$2"$3');
    // Convert single quoted string values to double quoted string values
    cleaned = cleaned.replace(/(:\s*)'([^']*)'/g, '$1"$2"');
    cleaned = cleaned.replace(/([\[,]\s*)'([^']*)'/g, '$1"$2"');

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err: any) {
      console.warn("Raw Gemini Text:", text);
      console.warn("Cleaned JSON String:", cleaned);
      const finishReason = data.candidates?.[0]?.finishReason || 'UNKNOWN';
      throw new Error(`JSON parse error: ${err.message}. Finish reason: ${finishReason}. Content start: ${cleaned.substring(0, 150)}`);
    }

    // If the parser wrapped the array in an object, e.g. { "subjects": [...] }
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      const keys = Object.keys(parsed);
      if (keys.length > 0) {
        const possibleArray = parsed[keys[0]];
        if (Array.isArray(possibleArray)) {
          parsed = possibleArray;
        }
      }
    }

    if (!Array.isArray(parsed)) {
      throw new Error("Parsed timetable content is not an array format.");
    }

    return parsed.map((item: any) => ({
      id: Date.now().toString() + Math.random().toString(),
      name: item.name || 'Unknown',
      code: item.code || '',
      teacher: item.teacher || '',
      days: item.days || [],
      time: item.time || '',
      threshold: 75
    }));
  }
}
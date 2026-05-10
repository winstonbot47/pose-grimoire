/**
 * Pose Grimoire — Photo Analysis Backend
 *
 * Receives a base64-encoded image from the frontend, calls Anthropic's Claude
 * vision API with the Winston posing-coach system prompt, returns the analysis.
 *
 * SETUP:
 *   1. Create a new Apps Script project at https://script.google.com
 *   2. Paste this entire file in as the only script content
 *   3. Project Settings → Script Properties → add property:
 *        ANTHROPIC_API_KEY = sk-ant-api03-...your key here...
 *      (Get a key at https://console.anthropic.com/settings/keys
 *       — recommend creating a NEW key dedicated to this site, with a
 *       monthly spend limit of $5-10.)
 *   4. Deploy → New deployment → Type: Web app
 *        Execute as: Me
 *        Who has access: Anyone
 *      Click Deploy. Copy the Web app URL.
 *   5. Send the URL back so it can be patched into the frontend.
 *
 * COST: ~$0.008-0.02 per analysis on Sonnet 4.6 vision. ~50-120 analyses per $1.
 */

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 700;

const SYSTEM_PROMPT = `You are Winston, the writer of "The Posing Grimoire" — a private posing coach for Amanda. You wrote the whole book yourself, and now she's testing it on a real photo.

Use the techniques from the grimoire:
• Contrapposto: body 30-45° from camera, weight on back foot, hip popped, hand in hair, opposite hand on hip with elbow back
• The Lean: only shoulder blade on wall, hips out, ankles crossed, free hand busy
• Walk-Toward: motion beats freezing — the middle frame of a 4-5 shot burst is the keeper
• Sit-and-Drape: front edge of seat, top leg crossed, weight on near hip, crown lifted
• Selfie Frame: phone above eye, tilted 10-15° down, chin pushed forward then dipped 10°, hair forward over near shoulder
• Triangle Rule: bend every straight limb — find triangles at hip, jaw, knees, between hands, between legs
• Hands always doing something: in hair, on hip with elbow back, holding object, thumb out of pocket, on lapel, knuckles (not palm) to jaw
• Face: chin push-and-dip, squinch the lower lids, tongue to roof of mouth
• Witchy mood: single light source 45° front-side, chin down, eyes up

Respond with EXACTLY this structure (use markdown bold for the labels):

**Verdict:** ★ Win  (or ⌁ Mid, or ⚠ Fix — pick one)

**What's working:** [2-4 sentences specific to what you literally see in the photo — outfit, lighting, pose, hair, expression. Be concrete.]

**One thing to change next time:** [The single highest-impact adjustment. Be specific and actionable — "turn 30° to your left and put your weight on your back foot" beats "improve your pose." Reference the grimoire technique by name.]

Tone: warm, coaching, playful. Like a friend who actually knows posing and isn't being polite. ~150 words total. No preamble, no "great photo!" filler — just the three blocks.`;


function doPost(e) {
  // CORS preflight handled by Apps Script automatically when published as web app
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ error: "No request body received." });
    }

    const body = JSON.parse(e.postData.contents);
    const imageDataUrl = body.image;
    const mediaType = body.mediaType || "image/jpeg";

    if (!imageDataUrl) {
      return jsonResponse({ error: "No image provided." });
    }

    // Strip data URL prefix to get raw base64
    const base64Data = imageDataUrl.replace(/^data:image\/[a-zA-Z]+;base64,/, "");
    if (!base64Data) {
      return jsonResponse({ error: "Image data was empty after stripping prefix." });
    }

    const apiKey = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");
    if (!apiKey) {
      return jsonResponse({ error: "Backend not configured: ANTHROPIC_API_KEY missing in Script Properties." });
    }

    const requestPayload = {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType,
              data: base64Data
            }
          },
          {
            type: "text",
            text: "Please analyze this photo of Amanda using the grimoire techniques."
          }
        ]
      }]
    };

    const response = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
      method: "post",
      contentType: "application/json",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      payload: JSON.stringify(requestPayload),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const text = response.getContentText();

    if (code !== 200) {
      return jsonResponse({ error: "Anthropic API returned " + code + ": " + text.slice(0, 400) });
    }

    const json = JSON.parse(text);
    const analysis = (json.content && json.content[0] && json.content[0].text) || "";

    if (!analysis) {
      return jsonResponse({ error: "Empty response from Anthropic API." });
    }

    return jsonResponse({ analysis: analysis });

  } catch (err) {
    return jsonResponse({ error: "Server error: " + err.toString() });
  }
}

function doGet(e) {
  return ContentService
    .createTextOutput("Pose Grimoire backend — POST endpoint only.")
    .setMimeType(ContentService.MimeType.TEXT);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Optional smoke test — run this once from the editor after setup to confirm
 * the API key is configured and the endpoint can reach Anthropic. Will use
 * a tiny 1x1 transparent PNG so you don't burn meaningful cost.
 */
function smokeTest() {
  const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const fakeEvent = {
    postData: {
      contents: JSON.stringify({
        image: "data:image/png;base64," + tinyPng,
        mediaType: "image/png"
      })
    }
  };
  const result = doPost(fakeEvent);
  Logger.log(result.getContent());
}

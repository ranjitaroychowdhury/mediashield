require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// builds the prompt string to send to Gemini
function buildPrompt(assetUrl, description) {
  let asset = "";
  if (assetUrl) asset += `Image URL: ${assetUrl}\n`;
  if (description) asset += `Description: ${description}`;
  return `You are a digital rights analyst for a sports media organization.

Asset to analyze:
${asset}

Respond ONLY in valid JSON. No text before or after the JSON object.
Use exactly this structure:
{
  "identity": "One sentence describing what this asset likely is",
  "riskLevel": "Medium",
  "riskReason": "One sentence explaining the risk rating",
  "platforms": ["platform type 1", "platform type 2", "platform type 3"],
  "searchQueries": ["query 1", "query 2", "query 3", "query 4", "query 5"]
}

riskLevel must be exactly one of: Low, Medium, High
platforms must have 3 to 5 items
searchQueries must have exactly 5 items`;
}

// extracts JSON from Gemini response text even if wrapped in markdown fences
function parseGeminiResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Could not parse JSON from Gemini response");
  }
}

// calls Gemini 1.5 Flash and returns parsed result
async function callGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Gemini API error");
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty response from Gemini");
  return parseGeminiResponse(text);
}

// handles scan requests from the frontend
app.post("/api/scan", async (req, res) => {
  const { assetUrl, description } = req.body;
  if (!assetUrl && !description) {
    return res.status(400).json({ error: "Provide an asset URL or description." });
  }
  try {
    const prompt = buildPrompt(assetUrl, description);
    const result = await callGemini(prompt);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: "Gemini API failed", detail: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`MediaShield running at http://localhost:${PORT}`);
});
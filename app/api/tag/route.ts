import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "OPENAI_API_KEY non trovata" },
        { status: 500 }
      );
    }

    const body = await req.json();
    const imageUrl = body?.imageUrl;

    if (!imageUrl) {
      return NextResponse.json(
        { error: "Manca imageUrl" },
        { status: 400 }
      );
    }

    const client = new OpenAI({ apiKey });

    const prompt = [
      "Analizza questa immagine di architettura.",
      'Restituisci SOLO JSON così: {"tags":["tag1","tag2","tag3"]}',
      "Regole:",
      "- massimo 8 tag",
      "- tag in italiano",
      "- tag brevi",
      "- niente duplicati",
      "- descrivi materiali, elementi architettonici, atmosfera e stile",
      "- non inventare cose non visibili",
    ].join("\n");

    const response = await client.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: prompt,
            },
            {
              type: "input_image",
              image_url: imageUrl,
            },
          ],
        },
      ] as any,
    });

    const text = response.output_text;
    console.log("RISPOSTA MODELLO:", text);

    try {
      const parsed = JSON.parse(text);
      return NextResponse.json(parsed);
    } catch {
      return NextResponse.json(
        {
          error: "Il modello non ha restituito JSON valido",
          raw: text,
        },
        { status: 500 }
      );
    }
  } catch (error: any) {
    console.error("ERRORE ROUTE TAG:", error);

    return NextResponse.json(
      { error: error?.message || "Errore sconosciuto nella route /api/tag" },
      { status: 500 }
    );
  }
}
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  generateChatCompletion,
  OpenRouterError,
  type OpenRouterMessage,
} from "../services/openrouter.service.js";
import { logActivity } from "../services/activity.service.js";

const router = Router();

const sendChatSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(8000),
});

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

// GET /api/investigations/:id/chat
router.get("/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const { data: inv } = await req.supabase!
      .from("investigations")
      .select("id")
      .eq("id", investigationId)
      .eq("user_id", req.user!.id)
      .maybeSingle();

    if (!inv) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const { data: messages, error } = await req.supabase!
      .from("chat_messages")
      .select("*")
      .eq("investigation_id", investigationId)
      .order("created_at", { ascending: true });

    if (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      messages: messages ?? [],
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/investigations/:id/chat
router.post("/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const parsed = sendChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid chat message.",
      });
    }

    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: investigation } = await req.supabase!
      .from("investigations")
      .select("*")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!investigation) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const [{ data: evidence }, { data: history }] = await Promise.all([
      req.supabase!
        .from("evidence")
        .select("id, title, evidence_type, content, metadata")
        .eq("investigation_id", investigationId)
        .order("created_at", { ascending: true }),
      req.supabase!
        .from("chat_messages")
        .select("role, content")
        .eq("investigation_id", investigationId)
        .order("created_at", { ascending: true })
        .limit(20),
    ]);

    const { data: userMessage, error: saveUserErr } = await req.supabase!
      .from("chat_messages")
      .insert({
        investigation_id: investigationId,
        user_id: userId,
        role: "user",
        content: parsed.data.message,
      })
      .select("*")
      .single();

    if (saveUserErr || !userMessage) {
      return res.status(400).json({
        success: false,
        message: saveUserErr?.message || "Failed to save chat message.",
      });
    }

    const evidenceSummary = (evidence ?? [])
      .map((item, idx) => {
        const meta = (item.metadata ?? {}) as Record<string, unknown>;
        const text =
          (typeof item.content === "string" && item.content.trim()) ||
          (typeof meta.extractedText === "string"
            ? meta.extractedText.trim()
            : "");
        return `Evidence ${idx + 1}: [${item.evidence_type}] ${item.title}\n${
          text ? text.slice(0, 2000) : "(no extracted text)"
        }`;
      })
      .join("\n\n");

    const systemPrompt = `You are RootTrace, an evidence-based investigation assistant.
You are helping analyze this investigation:
Title: ${investigation.title}
Category: ${investigation.category} | Severity: ${investigation.severity} | Status: ${investigation.status}
Description: ${investigation.description || "None"}
Current Root Cause: ${investigation.root_cause || "Not identified yet"}

Submitted Evidence:
${evidenceSummary || "No evidence attached yet."}

Rules:
- Base your answers strictly on the investigation details and evidence above.
- Clearly distinguish AI hypotheses from confirmed facts.
- Never fabricate file contents, logs, or test results.
- If information is missing, state what is unavailable and suggest what evidence to collect next.`;

    const messages: OpenRouterMessage[] = [
      { role: "system", content: systemPrompt },
      ...(history ?? []).map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as
          | "user"
          | "assistant",
        content: String(m.content),
      })),
      { role: "user", content: parsed.data.message },
    ];

    let completion: { content: string; model: string };
    try {
      completion = await generateChatCompletion(messages, {
        temperature: 0.3,
        maxTokens: 1400,
      });
    } catch (err) {
      if (err instanceof OpenRouterError) {
        return res.status(err.status).json({
          success: false,
          code: err.code,
          message: err.message,
          userMessage,
        });
      }
      throw err;
    }

    const { data: assistantMessage, error: saveAssistantErr } =
      await req.supabase!
        .from("chat_messages")
        .insert({
          investigation_id: investigationId,
          user_id: userId,
          role: "assistant",
          content: completion.content,
          metadata: {
            model: completion.model,
            isAiGenerated: true,
          },
        })
        .select("*")
        .single();

    if (saveAssistantErr || !assistantMessage) {
      return res.status(500).json({
        success: false,
        message: saveAssistantErr?.message || "Failed to save AI response.",
      });
    }

    await logActivity(req.supabase!, userId, "chat.message", investigationId, {
      model: completion.model,
    });

    return res.status(201).json({
      success: true,
      userMessage,
      assistantMessage,
      model: completion.model,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/investigations/:id/chat
router.delete("/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const { error } = await req.supabase!
      .from("chat_messages")
      .delete()
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Chat history cleared.",
    });
  } catch (error) {
    return next(error);
  }
});

export default router;


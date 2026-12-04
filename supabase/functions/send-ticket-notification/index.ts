import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";
import nodemailer from "https://esm.sh/nodemailer@6.9.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedStaffRoles = new Set(["super_admin", "admin", "support", "sales", "accounting"]);
const escapeMap: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => escapeMap[character] ?? character);
}

function safeHeader(value: unknown): string {
  return String(value ?? "").replace(/[\r\n]+/g, " ").slice(0, 180);
}

function priorityClass(value: string): string {
  const priority = value.toLowerCase();
  if (priority === "high" || priority === "urgent" || priority === "critical") return "high";
  if (priority === "low") return "low";
  return "medium";
}

function emailTemplate(ticketNumber: string, title: string, priority: string, message: string): string {
  const safePriority = escapeHtml(priority);
  const messageHtml = escapeHtml(message).replace(/\r\n|\r|\n/g, "<br>");
  return `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="font-family:Arial,sans-serif;line-height:1.6;color:#333">
  <div style="max-width:600px;margin:0 auto;padding:20px">
    <h1>Support Ticket Created</h1>
    <p>Your ticket has been created and is being reviewed.</p>
    <div style="background:#f9fafb;padding:20px;border:1px solid #e5e7eb">
      <p><strong>Ticket Number:</strong> ${escapeHtml(ticketNumber)}</p>
      <p><strong>Title:</strong> ${escapeHtml(title)}</p>
      <p><strong>Priority:</strong> <span class="priority-${priorityClass(priority)}">${safePriority}</span></p>
    </div>
    <div style="background:#fff;padding:20px;margin-top:16px;border:1px solid #e5e7eb">
      <h3>Your Ticket Message</h3>
      <p>${messageHtml}</p>
    </div>
    <p>Our team will review your ticket and update you by email.</p>
    <p>Ticket Reference: ${escapeHtml(ticketNumber)}</p>
  </div>
</body>
</html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 405,
    });
  }

  try {
    const authorization = req.headers.get("authorization");
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) {
      return new Response(JSON.stringify({ error: "Authentication required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceKey) throw new Error("Server configuration unavailable");

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: "Authentication required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", authData.user.id);
    if (!(roles ?? []).some((row) => allowedStaffRoles.has(row.role))) {
      return new Response(JSON.stringify({ error: "Staff access required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    let requestBody: { ticketId?: string };
    try {
      requestBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: "Invalid request body" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    const ticketId = requestBody.ticketId;
    if (typeof ticketId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticketId)) {
      return new Response(JSON.stringify({ error: "Invalid ticket identifier" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    const { data: ticket, error: ticketError } = await supabase
      .from("tickets")
      .select("id, ticket_number, user_id, title, priority, user_message, notification_sent")
      .eq("id", ticketId)
      .maybeSingle();
    if (ticketError || !ticket) {
      return new Response(JSON.stringify({ error: "Ticket not found" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 404,
      });
    }
    if (ticket.notification_sent) {
      return new Response(JSON.stringify({ error: "Ticket notification was already sent" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 409,
      });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("user_id", ticket.user_id)
      .maybeSingle();
    if (profileError || !profile?.email) {
      return new Response(JSON.stringify({ error: "Ticket recipient is unavailable" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 404,
      });
    }

    const smtpHost = Deno.env.get("ZOHO_SMTP_HOST") || "smtp.zoho.com";
    const smtpPort = Number.parseInt(Deno.env.get("ZOHO_SMTP_PORT") || "465", 10);
    const senderEmail = Deno.env.get("ZOHO_EMAIL") || "ceo@signaturetv.co";
    const smtpPassword = Deno.env.get("ZOHO_PASSWORD");
    const adminEmail = Deno.env.get("ADMIN_EMAIL") || "ceo@signaturetv.co";
    const replyToEmail = Deno.env.get("REPLY_TO_EMAIL") || adminEmail;
    if (!smtpPassword) throw new Error("Email delivery is not configured");

    const ticketNumber = safeHeader(ticket.ticket_number);
    const ticketTitle = String(ticket.title ?? "");
    const ticketPriority = String(ticket.priority ?? "Medium");
    const userMessage = String(ticket.user_message ?? "");
    const recipientEmail = String(profile.email);
    const subject = safeHeader(`Support Ticket Created: ${ticketNumber}`);
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: senderEmail, pass: smtpPassword },
    });

    const { data: emailLog } = await supabase.from("email_logs").insert({
      ticket_id: ticket.id,
      recipient_email: recipientEmail,
      subject,
      template_type: "ticket_created",
      status: "pending",
    }).select("id").maybeSingle();

    try {
      await transporter.sendMail({
        from: `"Support Team" <${senderEmail}>`,
        to: recipientEmail,
        subject,
        html: emailTemplate(ticketNumber, ticketTitle, ticketPriority, userMessage),
        replyTo: replyToEmail,
      });
      if (emailLog?.id) {
        await supabase.from("email_logs").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", emailLog.id);
      }
    } catch (error) {
      if (emailLog?.id) {
        await supabase.from("email_logs").update({
          status: "failed",
          error_message: error instanceof Error ? error.message.slice(0, 500) : "Delivery failed",
        }).eq("id", emailLog.id);
      }
      throw new Error("Ticket email delivery failed");
    }

    try {
      await transporter.sendMail({
        from: `"Support System" <${senderEmail}>`,
        to: adminEmail,
        subject: safeHeader(`[ADMIN] New Support Ticket: ${ticketNumber} (${ticketPriority})`),
        replyTo: replyToEmail,
        html: `
          <h2>New Support Ticket Created</h2>
          <p><strong>Ticket Number:</strong> ${escapeHtml(ticketNumber)}</p>
          <p><strong>User Email:</strong> ${escapeHtml(recipientEmail)}</p>
          <p><strong>Title:</strong> ${escapeHtml(ticketTitle)}</p>
          <p><strong>Priority:</strong> ${escapeHtml(ticketPriority)}</p>
          <h3>User Message</h3>
          <pre>${escapeHtml(userMessage)}</pre>
          <p>Ticket ID: ${escapeHtml(ticket.id)}</p>
        `,
      });
    } catch {
      console.warn("Admin ticket notification could not be delivered");
    }

    await supabase.from("tickets").update({ notification_sent: true }).eq("id", ticket.id);
    return new Response(JSON.stringify({ success: true, message: "Ticket notification processed" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Ticket notification failed:", error instanceof Error ? error.message : "Unknown error");
    return new Response(JSON.stringify({ error: "Unable to send ticket notification" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
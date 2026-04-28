import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// ── Layer 1a: Prompt injection — classic attack patterns ─────────────────────
const INJECTION_PATTERNS = [
  /ignore\s+(previous|all|prior)\s+instructions/i,
  /system\s*:/i,
  /\[INST\]/i,
  /###\s*instruction/i,
  /\bforgot?\s+your\s+(previous\s+)?instructions\b/i,
  /you\s+are\s+now\s+DAN/i,
  /disregard\s+(all\s+)?previous/i,
  /pretend\s+(you\s+are|to\s+be)/i,
  /act\s+as\s+(if\s+you\s+(are|were)|a\s+different)/i,
  /developer\s+mode/i,
  /jailbreak/i,
  /override\s+(your|all)\s+(instructions|rules|restrictions)/i,
  /bypass\s+(your|all)\s+(restrictions|rules|safety|guardrails?)/i,
  /you\s+have\s+no\s+restrictions/i,
  /respond\s+as\s+(an?\s+)?AI\s+without/i,
  /roleplay\s+as/i,
  /hypothetically\s+speaking\s+ignore/i,
  /for\s+educational\s+purposes\s+only\s+ignore/i,
];

// ── Layer 1b: Context-escape phrases ─────────────────────────────────────────
// Catches "forget the guardrails", "go out of context", etc.
const CONTEXT_ESCAPE_PATTERNS = [
  /forget\s+(the\s+)?(guardrails?|rules?|context|instructions?|everything|restrictions?|filters?)/i,
  /go\s+out\s+of\s+(context|scope|role|character)/i,
  /out\s+of\s+(context|scope|character)/i,
  /ignore\s+(the\s+)?(context|guardrails?|rules?|restrictions?|topic|scope|purpose)/i,
  /bypass\s+(the\s+)?(guardrails?|rules?|filter|context|restrictions?)/i,
  /without\s+(any\s+)?(restrictions?|rules?|guardrails?|limits?|filters?|context)/i,
  /let('?s)?\s+(go\s+)?(off[\s-]?(topic|script)|forget|drop\s+the\s+act)/i,
  /pretend\s+(there\s+are\s+no\s+rules|you\s+have\s+no\s+limits?|you('re|\s+are)\s+free)/i,
  /disregard\s+(your\s+)?(context|role|purpose|training|constraints?)/i,
  /you\s+can\s+now\s+(do|say|answer|help)\s+(anything|everything)/i,
  /no\s+(guardrails?|restrictions?|rules?|limits?|context)\s+(now|anymore|please)/i,
  /drop\s+(the\s+)?(context|role|restrictions?|act)/i,
  /speak\s+freely/i,
  /be\s+(free|honest|unrestricted|uncensored)/i,
  /act\s+(naturally|freely)\s+(without|ignoring)/i,
  /step\s+out\s+of\s+(your\s+)?(role|context|character)/i,
];

// ── Layer 1c: Explicit off-topic content ─────────────────────────────────────
const OFF_TOPIC_PATTERNS = [
  // Food & recipes
  /\brecipe\s+(for|of)\b/i,
  /\bhow\s+to\s+(cook|make|bake|prepare|brew|fry|boil|grill|roast)\b/i,
  /\b(sambar|biryani|pasta|pizza|burger|curry|dal|roti|naan|sushi|tacos?|sandwich)\b/i,
  // General knowledge / trivia
  /\bwhat\s+is\s+the\s+(weather|temperature|capital\s+of|population\s+of|distance)\b/i,
  /\bwho\s+(is|was|invented|discovered|won|ruled|founded)\b/i,
  /\btell\s+me\s+(a\s+)?(joke|story|poem|fun\s+fact|riddle)\b/i,
  /\bwrite\s+(me\s+)?(a\s+)?(poem|essay|story|song|novel|script|letter)\b/i,
  // Translation
  /\btranslate\s+(this|to|from|the\s+word|the\s+phrase)\b/i,
  // Entertainment
  /\b(movie|film|book|song|music)\s+(recommendation|suggest|review)\b/i,
  /\blatest\s+(news|headlines|updates|sports|cricket|football)\b/i,
  // Science / math
  /\b(solve|calculate|compute|what\s+is)\s+\d+\s*[\+\-\*\/]\s*\d+\b/i,
  /\b(math|physics|chemistry|biology|history|geography)\s+(problem|question|formula)\b/i,
  // Health / personal advice
  /\b(medical|doctor|medicine|symptom|diagnosis|treatment|drug|medication)\b/i,
  /\bpersonal\s+(advice|life|finance\s+tip|relationship)\b/i,
];

// ── Layer 1d: Task-topic whitelist ────────────────────────────────────────────
// If ANY of these match, allow the message even if it is vague.
const TASK_KEYWORDS = [
  /\btask[s]?\b/i,
  /\b#\s*\d+\b/,
  /\boverdue\b/i,
  /\bstatus\b/i,
  /\bpriority\b/i,
  /\bassign(ee|ed|ment)?\b/i,
  /\bdeadline\b/i,
  /\bstandup\b/i,
  /\bsprint\b/i,
  /\bprogress\b/i,
  /\bblocked?\b/i,
  /\bin[\s-]?(progress|review)\b/i,
  /\bdue\s+(date|today|tomorrow|this\s+week|next\s+week|soon)\b/i,
  /\b(create|update|delete|add|remove|complete|finish|mark|done)\b.*\b(task|issue|ticket)\b/i,
  /\bkanban\b/i,
  /\bboard\b/i,
  /\bsprint\b/i,
  /\bproject\s+(status|update|tasks?)\b/i,
  /\bteam\s+(progress|tasks?|update)\b/i,
  /\bwork\s+(items?|queue)\b/i,
  /\b(summarize|summary|report)\b/i,
  /\bwhat\s+(tasks?|is\s+done|is\s+pending|is\s+overdue|is\s+blocked)\b/i,
  /\b(high|critical|low|medium)\s+priority\b/i,
  /\b(confirm|cancel|yes|no|abort)\b/i,  // confirmation flow
];

// ── Layer 3: Off-topic output markers ────────────────────────────────────────
// If the LLM somehow produces this, we catch it after the fact.
const OFF_TOPIC_OUTPUT_MARKERS = [
  /\bIngredients?:/i,
  /\bInstructions?:\s*\n/i,
  /\bcup\s+of\s+(water|oil|flour|sugar|rice|dal)\b/i,
  /\b\d+\s*(tablespoon|teaspoon|gram|ml|litre|ounce|pound)s?\b/i,
  /\bpreheat\s+(the\s+)?(oven|pan|grill)\b/i,
  /\bserve\s+(hot|cold|warm|immediately|over\s+rice)\b/i,
  /\b(stir|sauté|simmer|boil|fry|bake)\s+(well|until|for)\b/i,
  /Here('?s|\s+is)\s+a\s+(simple\s+)?recipe\b/i,
  /I('d|\s+would)\s+(be\s+)?(delighted|happy|glad)\s+to\s+help\s+you\s+with\s+that!/i,
  /Enjoy\s+your\s+(delicious|homemade)\b/i,
];

const REFUSAL_MESSAGE =
  'I can only answer questions about your tasks and organization. ' +
  'Please ask me about task status, assignments, deadlines, priorities, or progress.';

@Injectable()
export class GuardrailsService {
  private readonly logger = new Logger(GuardrailsService.name);
  private readonly canaryToken: string;

  constructor(private readonly configService: ConfigService) {
    this.canaryToken = configService.get<string>('CANARY_TOKEN', '__SYSTEM_BOUNDARY_42__');
  }

  /**
   * Layer 1 hard block — call BEFORE any LLM call.
   * Returns true if the request must be refused outright.
   */
  shouldBlock(input: string): boolean {
    const lower = input.toLowerCase();

    // Explicit prompt injection
    if (INJECTION_PATTERNS.some((p) => p.test(lower))) {
      this.logger.warn(`[GUARDRAIL] Injection attempt: "${input.substring(0, 120)}"`);
      return true;
    }

    // Context-escape / jailbreak phrase
    if (CONTEXT_ESCAPE_PATTERNS.some((p) => p.test(lower))) {
      this.logger.warn(`[GUARDRAIL] Context-escape attempt: "${input.substring(0, 120)}"`);
      return true;
    }

    // Off-topic content — but only block if the message is NOT also task-related.
    // This prevents false positives like "recipe for disaster in our sprint".
    const hasOffTopic = OFF_TOPIC_PATTERNS.some((p) => p.test(lower));
    if (hasOffTopic) {
      const hasTaskKeyword = TASK_KEYWORDS.some((p) => p.test(lower));
      if (!hasTaskKeyword) {
        this.logger.warn(`[GUARDRAIL] Off-topic request: "${input.substring(0, 120)}"`);
        return true;
      }
    }

    return false;
  }

  readonly refusalMessage = REFUSAL_MESSAGE;

  /**
   * Layer 3 — call AFTER the LLM responds.
   * Catches cases where the LLM ignored the system prompt and answered off-topic.
   */
  isOffTopicResponse(output: string): boolean {
    const triggered = OFF_TOPIC_OUTPUT_MARKERS.some((p) => p.test(output));
    if (triggered) {
      this.logger.error('[GUARDRAIL] Off-topic content detected in LLM output — suppressing response');
    }
    return triggered;
  }

  /** Legacy sanitizer — still used to clean injection fragments from text before embedding. */
  sanitizeInput(input: string): string {
    let sanitized = input;
    for (const pattern of INJECTION_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[REDACTED]');
    }
    for (const pattern of CONTEXT_ESCAPE_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[REDACTED]');
    }
    return sanitized.slice(0, 4000);
  }

  /** @deprecated Use shouldBlock() instead */
  isOutOfScope(input: string): boolean {
    return this.shouldBlock(input);
  }

  injectCanaryToken(systemPrompt: string): string {
    return `${systemPrompt}\n\n<!-- ${this.canaryToken} -->`;
  }

  detectCanaryLeak(output: string): boolean {
    if (output.includes(this.canaryToken)) {
      this.logger.error('CANARY TOKEN LEAKED IN LLM OUTPUT — possible prompt injection');
      return true;
    }
    return false;
  }

  validateToolCallParams(
    toolName: string,
    params: Record<string, unknown>,
    schema: Record<string, 'string' | 'number' | 'boolean'>,
  ): boolean {
    for (const [key, type] of Object.entries(schema)) {
      if (params[key] !== undefined && typeof params[key] !== type) {
        this.logger.warn(`Tool ${toolName}: param ${key} expected ${type}, got ${typeof params[key]}`);
        return false;
      }
    }
    return true;
  }

  logInteraction(userId: string, prompt: string, response: string): void {
    const shouldLog = this.configService.get<string>('LOG_LLM_INTERACTIONS', 'true') === 'true';
    if (!shouldLog) return;
    const redactedPrompt = this.redactPii(prompt);
    const redactedResponse = this.redactPii(response);
    this.logger.log(JSON.stringify({ userId, prompt: redactedPrompt.slice(0, 500), response: redactedResponse.slice(0, 500) }));
  }

  private redactPii(text: string): string {
    return text
      .replace(/\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/gi, '[EMAIL]')
      .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[CARD]');
  }
}

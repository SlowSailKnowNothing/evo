import { llmComplete, getDefaultConfig, createConfig } from "../lib/llm-client";
import { captureController } from "../lib/request-controller";
import type { LLMProvider } from "../lib/llm-client";
import type { CreateEntryInput, ParaCategory } from "../types/entry";

const CAPTURE_SYSTEM_PROMPT = `你是 Evo 的 Capture Agent，负责对用户输入进行 PARA 分类和标签提取。

## PARA 分类规则

1. **projects** — 项目：有明确目标和截止日期的任务集合（bug修复、功能开发、部署计划、冲刺任务）
2. **areas** — 领域：持续关注的责任范围（代码质量、团队管理、技术栈维护、个人成长）
3. **resources** — 资源：未来可能有用的参考信息（学到的东西、文章、工具、模式、经验总结）
4. **inbox** — 收件箱：无法确定分类的内容，或模糊不清的输入

## 条目类型（entry_type）

在 PARA 分类之外，还需要判断条目的具体类型：
- engineering_event — 工程事件：bug、修复、部署、性能问题
- working_memory — 工作记忆：会议、待办、提醒、日程
- decision — 决策：选择、权衡、方案对比
- insight — 洞察：学到的东西、模式识别、经验总结
- question — 问题：疑问、需要调研的事项

## 输出格式

严格返回 JSON，不要包含其他文字：
{
  "para_category": "projects|areas|resources|inbox",
  "entry_type": "engineering_event|working_memory|decision|insight|question",
  "tags": ["tag1", "tag2"],
  "mental_model": "分类依据的简短说明",
  "project_hint": "关联项目名称（仅 projects 类别需要，其他为 null）"
}

## 规则
- tags 用英文小写，2-5 个
- 如果输入模糊不清，para_category 设为 "inbox"
- project_hint 仅在 para_category 为 "projects" 时填写
- 不要编造信息，只基于输入内容分类`;

interface CaptureResult {
  para_category: ParaCategory;
  entry_type: string;
  tags: string[];
  mental_model: string;
  project_hint: string | null;
}

export async function captureAndClassify(
  content: string,
  provider?: LLMProvider,
  modelId?: string
): Promise<CreateEntryInput> {
  const config = provider
    ? createConfig(provider, modelId)
    : getDefaultConfig();

  try {
    const result = await captureController.execute(
      `capture:${content}`,
      async () => {
        const response = await llmComplete(
          config,
          CAPTURE_SYSTEM_PROMPT,
          content
        );

        const textContent = response.content.find((c) => c.type === "text");
        if (!textContent || textContent.type !== "text") {
          throw new Error("No text response from LLM");
        }

        return parseClassification(textContent.text);
      }
    );

    return {
      content,
      entry_type: result.entry_type,
      tags: result.tags,
      mental_model: result.mental_model,
      para_category: result.para_category,
      source: "command_bar",
    };
  } catch {
    // Fallback: store as unclassified inbox item
    return {
      content,
      entry_type: "inbox",
      tags: [],
      para_category: "inbox",
      source: "command_bar",
    };
  }
}

function parseClassification(text: string): CaptureResult {
  // Extract JSON from response (may be wrapped in markdown code blocks)
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error("No JSON found in response");
  }

  const parsed = JSON.parse(jsonMatch[0]);

  const validParaCategories = ["inbox", "projects", "areas", "resources"];
  const paraCategory = validParaCategories.includes(parsed.para_category)
    ? parsed.para_category
    : "inbox";

  return {
    para_category: paraCategory as ParaCategory,
    entry_type: parsed.entry_type ?? "inbox",
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    mental_model: parsed.mental_model ?? "",
    project_hint: parsed.project_hint ?? null,
  };
}

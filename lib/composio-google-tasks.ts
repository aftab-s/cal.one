import type { Composio } from "@composio/core";

type ComposioClient = Pick<Composio, "tools" | "toolkits">;

type RawTool = {
  slug?: string;
  toolkit?: {
    slug?: string;
  };
};

type RawToolkit = {
  slug: string;
  meta?: {
    availableVersions?: string[];
  };
};

const GOOGLE_TASKS_TOOLKIT = "googletasks";

function normalizeToolSlug(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

function pickToolSlug(tools: RawTool[], patterns: RegExp[]) {
  const slugs = tools.map((tool) => tool.slug).filter((slug): slug is string => Boolean(slug));

  for (const pattern of patterns) {
    const match = slugs.find((slug) => pattern.test(slug) || pattern.test(normalizeToolSlug(slug)));
    if (match) return match;
  }

  return "";
}

export async function resolveGoogleTasksToolSlugs(composio: ComposioClient) {
  const toolkit = (await composio.toolkits.get(GOOGLE_TASKS_TOOLKIT)) as RawToolkit;
  const rawTools = await composio.tools.getRawComposioTools({
    toolkits: [GOOGLE_TASKS_TOOLKIT],
    limit: 500
  });

  const tools = Array.isArray(rawTools) ? rawTools : (rawTools as { items?: RawTool[] }).items ?? [];
  const availableToolSlugs = tools.map((tool) => tool.slug).filter((slug): slug is string => Boolean(slug));

  return {
    toolkitVersion: toolkit.meta?.availableVersions?.[0] ?? "latest",
    availableToolSlugs,
    // Use $ anchor or negative lookahead to avoid matching CREATE_TASK_LIST
    createTaskSlug: pickToolSlug(tools, [/CREATE_TASK$/, /ADD_TASK$/, /INSERT_TASK$/]),
    listTaskSlug: pickToolSlug(tools, [/GET_ALL_TASKS/, /LIST_TASKS/, /GET_TASKS/, /FETCH_TASKS/]),
    listTaskListsSlug: pickToolSlug(tools, [/LIST_TASKLISTS/, /GET_TASKLISTS/, /LIST_TASK_LISTS/, /GET_TASK_LISTS/]),
    updateTaskSlug: pickToolSlug(tools, [/UPDATE_TASK/, /PATCH_TASK/, /EDIT_TASK/]),
    deleteTaskSlug: pickToolSlug(tools, [/DELETE_TASK/, /REMOVE_TASK/, /DESTROY_TASK/])
  };
}
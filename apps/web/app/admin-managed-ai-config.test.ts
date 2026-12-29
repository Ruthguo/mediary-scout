import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryWorkflowRepository, FREE_LLM_PRESET } from "@media-track/workflow";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * AI 模型配置管理员统一管理（多用户）：读时继承站主配置（getAccountScopedSettings
 * 对 ADMIN_MANAGED_AI_SETTING_KEYS 改读站主行），写时只有站主能改（actions 门禁）。
 * 单用户行为不变。各账号历史自存行保留但不再生效。
 */
describe("admin-managed AI config", () => {
  let repo: InMemoryWorkflowRepository;
  let accountId: string;
  let actions: typeof import("./actions");
  let rt: typeof import("../lib/workflow-runtime");
  const probeMock = vi.fn();
  const OWNER = "acct_default";
  const MEMBER = "acct_member";
  const prevMultiUser = process.env.MEDIA_TRACK_MULTI_USER;
  const prevDemo = process.env.MEDIA_TRACK_DEMO_MODE;
  const noEnv = {} as unknown as NodeJS.ProcessEnv;

  beforeEach(async () => {
    delete process.env.MEDIA_TRACK_DEMO_MODE;
    delete process.env.MEDIA_TRACK_MULTI_USER;
    probeMock.mockReset();
    repo = new InMemoryWorkflowRepository();
    // InMemory 不种子账号：站主行要自己建（生产 DB 的 acct_default 种子 is_owner=true）。
    await repo.createAccount({
      id: OWNER,
      username: "owner",
      passwordHash: "x",
      groupId: null,
      isOwner: true,
      createdAt: "2026-09-01T00:00:00.000Z",
    });
    await repo.createAccount({
      id: MEMBER,
      username: "member",
      passwordHash: "x",
      groupId: null,
      isOwner: false,
      createdAt: "2026-09-01T00:00:00.000Z",
    });
    accountId = OWNER;
    vi.resetModules();
    vi.doMock("../lib/workflow-runtime", async () => {
      const actual = await vi.importActual<typeof import("../lib/workflow-runtime")>(
        "../lib/workflow-runtime",
      );
      return {
        ...actual,
        getWorkflowRepository: () => repo,
        getCurrentAccountId: async () => accountId,
      };
    });
    vi.doMock("../lib/jev-probe", async () => {
      const actual = await vi.importActual<typeof import("../lib/jev-probe")>("../lib/jev-probe");
      return { ...actual, probeJev: probeMock };
    });
    rt = await import("../lib/workflow-runtime");
    actions = await import("./actions");
  });

  afterEach(() => {
    vi.doUnmock("../lib/workflow-runtime");
    vi.doUnmock("../lib/jev-probe");
    vi.resetModules();
    if (prevMultiUser !== undefined) process.env.MEDIA_TRACK_MULTI_USER = prevMultiUser;
    else delete process.env.MEDIA_TRACK_MULTI_USER;
    if (prevDemo !== undefined) process.env.MEDIA_TRACK_DEMO_MODE = prevDemo;
    else delete process.env.MEDIA_TRACK_DEMO_MODE;
  });

  const resolveFor = (id: string) =>
    rt.resolveAgentModelConfig(rt.getAccountScopedSettings(id, repo), noEnv);

  it("ADMIN_MANAGED_AI_SETTING_KEYS 与 LLM_*/JEV_* 常量不漂移", () => {
    expect([...rt.ADMIN_MANAGED_AI_SETTING_KEYS].sort()).toEqual(
      [
        rt.LLM_BASE_URL_SETTING_KEY,
        rt.LLM_API_KEY_SETTING_KEY,
        rt.LLM_MODEL_ID_SETTING_KEY,
        rt.JEV_API_KEY_SETTING_KEY,
        rt.JEV_BASE_URL_SETTING_KEY,
        rt.JEV_PREFILTER_ENABLED_SETTING_KEY,
        rt.JEV_HEALTH_SETTING_KEY,
        rt.JEV_MODEL_SETTING_KEY,
        rt.JEV_PROBED_FOR_SETTING_KEY,
      ].sort(),
    );
  });

  it("多用户：非站主解析到站主 LLM 配置（自己的历史行被忽略），站主改后立即生效", async () => {
    process.env.MEDIA_TRACK_MULTI_USER = "1";
    await repo.setAccountSetting(OWNER, "llm_base_url", "https://owner.example/v1");
    await repo.setAccountSetting(OWNER, "llm_model_id", "owner-model");
    await repo.setAccountSetting(OWNER, "llm_api_key", "sk-owner");
    await repo.setAccountSetting(MEMBER, "llm_base_url", "https://member.example/v1");
    await repo.setAccountSetting(MEMBER, "llm_model_id", "member-model");
    await repo.setAccountSetting(MEMBER, "llm_api_key", "sk-member");

    expect(await resolveFor(MEMBER)).toMatchObject({
      baseURL: "https://owner.example/v1",
      modelId: "owner-model",
      apiKey: "sk-owner",
    });

    // 站主改一次 → 所有用户跟随（读时继承，无复制）。
    await repo.setAccountSetting(OWNER, "llm_base_url", "https://owner2.example/v1");
    await repo.setAccountSetting(OWNER, "llm_model_id", "owner-model-2");
    expect(await resolveFor(MEMBER)).toMatchObject({
      baseURL: "https://owner2.example/v1",
      modelId: "owner-model-2",
    });
    // 成员自己的历史行原样保留（可回滚），只是不生效。
    expect(await repo.getAccountSetting(MEMBER, "llm_model_id")).toBe("member-model");
  });

  it("多用户：站主未配置时回落免费预设，不读成员自己的行", async () => {
    process.env.MEDIA_TRACK_MULTI_USER = "1";
    await repo.setAccountSetting(MEMBER, "llm_base_url", "https://member.example/v1");
    await repo.setAccountSetting(MEMBER, "llm_model_id", "member-model");

    const resolved = await resolveFor(MEMBER);
    expect(resolved.source).toBe("free-preset");
    expect(resolved).toMatchObject({
      baseURL: FREE_LLM_PRESET.baseURL,
      modelId: FREE_LLM_PRESET.modelId,
    });
  });

  it("多用户：Jev 整套（key/地址/开关/探活）同样继承站主；非 AI 设置仍按账号", async () => {
    process.env.MEDIA_TRACK_MULTI_USER = "1";
    await repo.setAccountSetting(OWNER, "jev_api_key", "sk-jev-owner");
    await repo.setAccountSetting(OWNER, "jev_base_url", "https://jev-owner.example/v1");
    await repo.setAccountSetting(OWNER, "jev_prefilter_enabled", "1");
    await repo.setAccountSetting(OWNER, "jev_health", "ok");
    await repo.setAccountSetting(
      OWNER,
      "jev_probed_for",
      rt.jevConfigFingerprint("sk-jev-owner", "https://jev-owner.example/v1"),
    );
    await repo.setAccountSetting(MEMBER, "jev_prefilter_enabled", "0");
    await repo.setAccountSetting(MEMBER, "quality_preference", "high");
    await repo.setAccountSetting(OWNER, "quality_preference", "medium");

    const scoped = rt.getAccountScopedSettings(MEMBER, repo);
    const jev = await rt.getJevConfig(scoped, noEnv);
    expect(jev).toMatchObject({
      apiKey: "sk-jev-owner",
      baseUrl: "https://jev-owner.example/v1",
      enabled: true,
      health: "ok",
    });
    expect(rt.isJevPrefilterActive(jev)).toBe(true);
    // 非 AI 的账号设置不受影响。
    expect(await scoped.getSetting("quality_preference")).toBe("high");
  });

  it("单用户：仍读本账号配置，行为不变", async () => {
    await repo.setAccountSetting(MEMBER, "llm_base_url", "https://member.example/v1");
    await repo.setAccountSetting(MEMBER, "llm_model_id", "member-model");
    expect(await resolveFor(MEMBER)).toMatchObject({
      baseURL: "https://member.example/v1",
      modelId: "member-model",
    });
  });

  it("多用户非站主：六个 AI 写 action 全部被拒且不写库、不探活", async () => {
    process.env.MEDIA_TRACK_MULTI_USER = "1";
    accountId = MEMBER;
    const message = "只有站主可以修改 AI 模型配置（管理员统一管理）。";

    expect(
      await actions.saveLlmConfigAction({ baseURL: "https://x.example/v1", modelId: "m", apiKey: "sk-x" }),
    ).toEqual({ success: false, message });
    expect(await actions.restoreFreeLlmAction()).toEqual({ success: false, message });
    expect(await actions.testLlmConnectionAction()).toEqual({ ok: false, message });
    expect(await actions.saveJevConfigAction({ apiKey: "sk-x", baseUrl: "" })).toEqual({
      success: false,
      message,
    });
    expect(await actions.clearJevConfigAction()).toEqual({ success: false, message });
    expect(await actions.setJevPrefilterEnabledAction(true)).toEqual({ success: false, message });

    expect(probeMock).not.toHaveBeenCalled();
    expect(await repo.getAccountSetting(MEMBER, "llm_base_url")).toBeNull();
    expect(await repo.getAccountSetting(MEMBER, "jev_prefilter_enabled")).toBeNull();
  });

  it("多用户站主：保存后成员立即解析到新配置", async () => {
    process.env.MEDIA_TRACK_MULTI_USER = "1";
    accountId = OWNER;
    expect(
      await actions.saveLlmConfigAction({
        baseURL: "https://new-owner.example/v1",
        modelId: "new-model",
        apiKey: "sk-new",
      }),
    ).toEqual({ success: true });
    expect(await resolveFor(MEMBER)).toMatchObject({
      baseURL: "https://new-owner.example/v1",
      modelId: "new-model",
      apiKey: "sk-new",
    });
  });
});

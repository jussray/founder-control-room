import { describe, expect, it, vi } from "vitest";
import { scanPublicForks } from "./publicForks.js";

const project = { slug: "example", name: "Example", repository: "jussray/example" };
const external = { full_name: "outside/copy", html_url: "https://github.com/outside/copy", private: false, fork: true };

describe("public GitHub REST fork discovery", () => {
  it("does not search without a public visibility witness", async () => {
    const request = vi.fn(async () => Response.json([]));
    expect((await scanPublicForks(project, false, request)).status).toBe("withheld");
    expect(request).not.toHaveBeenCalled();
  });
  it("returns only valid public external fork records with accurate provenance", async () => {
    const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json([
      external, { ...external, full_name: "outside/private", html_url: "https://github.com/outside/private", private: true },
      { ...external, full_name: "jussray/internal", html_url: "https://github.com/jussray/internal" },
      { ...external, html_url: "https://example.org/copy" },
      { ...external, fork: false },
    ]));
    const result = await scanPublicForks(project, true, request);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({ source: "github_rest", sourceTool: "github_rest_list_forks", externalRepository: "outside/copy" });
    expect(result.status).toBe("partial");
    expect(new Headers(request.mock.calls[0]?.[1].headers).has("authorization")).toBe(false);
  });
  it("reports empty results independently from failure", async () => {
    expect(await scanPublicForks(project, true, async () => Response.json([]))).toMatchObject({ status: "complete", candidates: [] });
    expect(await scanPublicForks(project, true, async () => new Response(null, { status: 403 }))).toMatchObject({ status: "unavailable", candidates: [] });
    expect(await scanPublicForks(project, true, async () => Response.json({}))).toMatchObject({ status: "unavailable", candidates: [] });
  });
  it("reports pagination instead of silently treating the first page as exhaustive", async () => {
    const result = await scanPublicForks(project, true, async () => Response.json([external], { headers: { link: '<https://api.github.com/repos/jussray/example/forks?page=2>; rel="next"' } }));
    expect(result.status).toBe("partial");
    expect(result.candidates).toHaveLength(1);
  });
});

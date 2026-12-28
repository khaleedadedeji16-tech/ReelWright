import { Suspense } from "react";
import { AppShell } from "@/components/dashboard/app-shell";
import { LogoutButton } from "@/components/dashboard/logout-button";
import { RecipeForm, RecipeTestForm } from "@/components/dashboard/recipe-forms";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { humanizeStatus, statusTone } from "@/lib/dashboard/view-models";
import { createClient } from "@/lib/supabase/server";

function jsonText(value: unknown): string {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return "{}";
  }
}

async function RecipesContent() {
  const viewer = await requireAccess("/admin/recipes");
  const supabase = await createClient();
  const [recipesResult, testsResult] = await Promise.all([
    supabase
      .from("workflow_templates")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("recipe_test_results")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const recipes = recipesResult.data ?? [];
  const tests = testsResult.data ?? [];
  const setupNeeded = Boolean(recipesResult.error || testsResult.error);
  if (recipesResult.error) {
    console.error("[admin recipes] list failed", {
      code: recipesResult.error.code,
      message: recipesResult.error.message,
    });
  }
  void viewer;

  return (
    <AppShell
      siteName="ReelWright"
      roleLabel="Admin"
      navLinks={[
        { href: "/admin", label: "Admin home" },
        { href: "/admin/recipes", label: "Recipes" },
        { href: "/admin/demo/author", label: "Author demo" },
        { href: "/admin/demo/creator", label: "Creator demo" },
        { href: "/admin/demo/fanvue", label: "Fanvue demo" },
        { href: "/admin/styleguide", label: "Style guide" },
      ]}
      activeHref="/admin/recipes"
      title="Recipes"
      subtitle="Locked ComfyUI recipes. Test 20 videos, then set one live. Users never see the boxes."
      sidebarAccount={<LogoutButton />}
      assistantLabel={null}
    >
      <div className="flex max-w-6xl flex-col gap-6">
        {setupNeeded ? (
          <Card title="Recipe tables need one setup step">
            <p className="text-muted">
              Recipes are not set up in this database yet. Run migration 0009 in the test
              Supabase project, then refresh this page.
            </p>
          </Card>
        ) : null}

        <Card title="Add a recipe">
          <RecipeForm
            values={{
              name: "",
              kind: "video_shot",
              status: "draft",
              recipeKey: "",
              version: "1",
              minHelperVersion: "",
              workflow: "{}",
              inputMap: "{}",
              modelManifest: "{}",
            }}
          />
        </Card>

        <section aria-label="Saved recipes" className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold">Saved recipes</h2>
          {recipes.length === 0 ? (
            <Card>
              <p className="text-muted">
                No recipes yet. Story jobs will show a plain setup message until one recipe is
                tested and set live.
              </p>
            </Card>
          ) : (
            recipes.map((recipe) => (
              <Card key={recipe.id} title={`${recipe.name} · v${recipe.version}`}>
                <div className="mb-5 flex flex-wrap items-center gap-2">
                  <Badge variant={statusTone(recipe.status)}>{humanizeStatus(recipe.status)}</Badge>
                  <Badge variant="neutral">{recipe.recipe_key || "no key"}</Badge>
                  <Badge variant="neutral">{humanizeStatus(recipe.kind)}</Badge>
                  {recipe.is_active ? <Badge variant="success">Active</Badge> : null}
                </div>
                <RecipeForm
                  values={{
                    id: recipe.id,
                    name: recipe.name,
                    kind: recipe.kind,
                    status: recipe.status,
                    recipeKey: recipe.recipe_key ?? "",
                    version: String(recipe.version),
                    minHelperVersion: recipe.min_helper_version ?? "",
                    workflow: jsonText(recipe.workflow),
                    inputMap: jsonText(recipe.input_map),
                    modelManifest: jsonText(recipe.model_manifest),
                  }}
                />
              </Card>
            ))
          )}
        </section>

        <Card title="Record a recipe test">
          <RecipeTestForm
            recipes={recipes.map((recipe) => ({
              id: recipe.id,
              name: recipe.name,
              version: recipe.version,
            }))}
          />
        </Card>

        <Card title="Recent test results">
          {tests.length === 0 ? (
            <p className="text-muted">No test results yet. Aim for 20 videos with the same character.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {tests.map((test) => {
                const recipe = recipes.find((r) => r.id === test.workflow_template_id);
                return (
                  <li key={test.id} className="rounded-control border p-3">
                    <p className="font-medium">
                      {recipe ? `${recipe.name} v${recipe.version}` : "Recipe"} ·{" "}
                      {humanizeStatus(test.status)}
                    </p>
                    <p className="mt-1 text-muted">
                      {test.good_videos} good · {test.failed_videos} failed · {test.total_videos}{" "}
                      total
                      {test.average_seconds ? ` · ${test.average_seconds}s average` : ""}
                      {test.total_cost_usd ? ` · $${test.total_cost_usd} test cost` : ""}
                    </p>
                    {test.notes ? <p className="mt-1 text-muted">{test.notes}</p> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <RecipesContent />
    </Suspense>
  );
}

"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addRecipeTestResult,
  importRecipe1Pack,
  saveRecipe,
  type RecipeFormState,
} from "@/lib/admin/actions";

const initialState: RecipeFormState = {};

type Action = (previous: RecipeFormState, formData: FormData) => Promise<RecipeFormState>;

function useRecipeForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function Messages({ state }: { state: RecipeFormState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2.5 text-success-text">
          {state.saved}
        </p>
      ) : null}
    </>
  );
}

export type RecipeFormValues = {
  id?: string;
  name: string;
  kind: string;
  status: string;
  recipeKey: string;
  version: string;
  minHelperVersion: string;
  workflow: string;
  inputMap: string;
  modelManifest: string;
};

export function RecipeForm({ values }: { values: RecipeFormValues }) {
  const [fields, setFields] = useState(values);
  const set = (name: keyof RecipeFormValues) => (value: string) =>
    setFields((current) => ({ ...current, [name]: value }));
  const { state, formAction, pending, handleSubmit } = useRecipeForm(saveRecipe);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <Messages state={state} />
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Input label="Recipe name" name="name" value={fields.name} maxLength={120} required
          onChange={(e) => set("name")(e.target.value)} error={state.fieldErrors?.name} />
        <Input label="Recipe key" name="recipeKey" value={fields.recipeKey} maxLength={64} required
          placeholder="recipe-1" onChange={(e) => set("recipeKey")(e.target.value)}
          error={state.fieldErrors?.recipeKey} />
        <Select label="Kind" name="kind" value={fields.kind}
          onChange={(e) => set("kind")(e.target.value)} error={state.fieldErrors?.kind}>
          <option value="video_shot">Video shot</option>
          <option value="image">Image</option>
        </Select>
        <Select label="Status" name="status" value={fields.status}
          onChange={(e) => set("status")(e.target.value)} error={state.fieldErrors?.status}>
          <option value="draft">Draft — nobody uses it</option>
          <option value="testing">Testing — owner only</option>
          <option value="live">Live — user jobs can use it</option>
          <option value="paused">Paused</option>
          <option value="retired">Retired</option>
        </Select>
        <Input label="Version" name="version" value={fields.version} inputMode="numeric" required
          onChange={(e) => set("version")(e.target.value)} error={state.fieldErrors?.version} />
        <Input label="Minimum Helper version" name="minHelperVersion" value={fields.minHelperVersion}
          maxLength={40} placeholder="For example: 0.1.0"
          onChange={(e) => set("minHelperVersion")(e.target.value)}
          error={state.fieldErrors?.minHelperVersion} />
      </div>
      <Textarea label="Workflow JSON" name="workflow" value={fields.workflow} rows={10}
        placeholder="Paste the locked ComfyUI workflow JSON here. No file upload yet."
        onChange={(e) => set("workflow")(e.target.value)} error={state.fieldErrors?.workflow} />
      <Textarea label="Input map JSON" name="inputMap" value={fields.inputMap} rows={5}
        placeholder='For example: {"scenePrompt":"node-6.text"}'
        onChange={(e) => set("inputMap")(e.target.value)} error={state.fieldErrors?.inputMap} />
      <Textarea label="Model manifest JSON" name="modelManifest" value={fields.modelManifest} rows={5}
        placeholder='For example: {"models":[{"name":"model.safetensors"}]}'
        onChange={(e) => set("modelManifest")(e.target.value)}
        error={state.fieldErrors?.modelManifest} />
      <p className="text-muted">
        Test a recipe with 20 videos before setting it live. Do not change a live recipe in the
        middle of a user&apos;s story; save a new version instead.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        {values.id ? "Save recipe" : "Add recipe"}
      </Button>
    </form>
  );
}

export function RecipeTestForm({
  recipes,
}: {
  recipes: Array<{ id: string; name: string; version: number }>;
}) {
  const [fields, setFields] = useState({
    workflowTemplateId: recipes[0]?.id ?? "",
    status: "passed",
    totalVideos: "20",
    goodVideos: "",
    failedVideos: "",
    averageSeconds: "",
    totalCostUsd: "",
    notes: "",
  });
  const set = (name: keyof typeof fields) => (value: string) =>
    setFields((current) => ({ ...current, [name]: value }));
  const { state, formAction, pending, handleSubmit } = useRecipeForm(addRecipeTestResult);
  if (recipes.length === 0) {
    return <p className="text-muted">Add a recipe first, then record its 20-video test here.</p>;
  }
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <Messages state={state} />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Select label="Recipe" name="workflowTemplateId" value={fields.workflowTemplateId}
          onChange={(e) => set("workflowTemplateId")(e.target.value)}>
          {recipes.map((recipe) => (
            <option key={recipe.id} value={recipe.id}>
              {recipe.name} (v{recipe.version})
            </option>
          ))}
        </Select>
        <Select label="Test status" name="status" value={fields.status}
          onChange={(e) => set("status")(e.target.value)} error={state.fieldErrors?.status}>
          <option value="running">Running</option>
          <option value="passed">Passed</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        <Input label="Total videos tested" name="totalVideos" value={fields.totalVideos}
          inputMode="numeric" required onChange={(e) => set("totalVideos")(e.target.value)}
          error={state.fieldErrors?.totalVideos} />
        <Input label="Good videos" name="goodVideos" value={fields.goodVideos}
          inputMode="numeric" required onChange={(e) => set("goodVideos")(e.target.value)} />
        <Input label="Failed videos" name="failedVideos" value={fields.failedVideos}
          inputMode="numeric" required onChange={(e) => set("failedVideos")(e.target.value)} />
        <Input label="Average seconds per video" name="averageSeconds" value={fields.averageSeconds}
          inputMode="decimal" onChange={(e) => set("averageSeconds")(e.target.value)}
          error={state.fieldErrors?.averageSeconds} />
        <Input label="Total test cost (USD)" name="totalCostUsd" value={fields.totalCostUsd}
          inputMode="decimal" onChange={(e) => set("totalCostUsd")(e.target.value)}
          error={state.fieldErrors?.totalCostUsd} />
      </div>
      <Textarea label="Notes" name="notes" value={fields.notes} rows={3} maxLength={2000}
        placeholder="What was good? What failed? Same character in every video?"
        onChange={(e) => set("notes")(e.target.value)} error={state.fieldErrors?.notes} />
      <Button type="submit" loading={pending} className="self-start">
        Save test result
      </Button>
    </form>
  );
}

export function RecipePackImportForm() {
  const { state, formAction, pending, handleSubmit } = useRecipeForm(importRecipe1Pack);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <p className="text-muted">
        Adds or refreshes Recipe 1 (v1) from the pack in the code, as testing and off. It never
        makes a recipe live, and it will not touch Recipe 1 if it is already live. The pack is
        still a template until real models, checksums and ComfyUI node ids replace the
        placeholders and the 20-video test passes.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        Import Recipe 1 pack
      </Button>
    </form>
  );
}

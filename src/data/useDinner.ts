import { useState, useEffect, useRef } from "react";
import { useMutation, useAction, useQuery, ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id, Doc } from "../../convex/_generated/dataModel";
import { preview } from "./preview";
export type Board = FunctionReturnType<typeof api.dinners.get>;
export const client = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);
type Ref = { code: string; dinnerId: Id<"dinners"> };
type Session = Ref & { cookId: Id<"cooks"> };
const key = (id: string) => "heard:" + id;
function remember(session: Session) {
  localStorage.setItem(key(session.dinnerId), session.cookId);
  return session;
}
export function useRoute() {
  const path = location.pathname;
  const code = path.split("/")[2];
  const kitchen = useQuery(api.kitchens.byCode, code ? { code } : "skip");

  const sample = useAction(api.dinners.sample);
  const createKitchen = useAction(api.kitchens.create);
  const create = useMutation(api.dinners.create);
  const [failed, fail] = useState(false);
  const [demo, setDemo] = useState<Session>();
  const once = useRef(false);
  useEffect(() => {
    if (path === "/" && !once.current) {
      once.current = true;
      void sample({})
        .then((session) => setDemo(remember(session)))
        .catch(() => fail(true));
    }
  }, [path, sample]);
  async function host(
    settings:
      | { name: string; shelves: number[]; hobRings: number; preheatMin: number; shareWithinC: number }
      | string,
    name: string,
    serveAt: number,
  ) {
    const code = typeof settings === "string" ? settings : await createKitchen(settings);
    remember(await create({ code, name, title: "Dinner", serveAt }));
    location.assign("/k/" + code);
  }
  return {
    host,
    failed,
    unknown: kitchen === null,
    refData: kitchen?.dinnerId
      ? { code, dinnerId: kitchen.dinnerId }
      : demo
        ? { code: demo.code, dinnerId: demo.dinnerId }
        : undefined,
  };
}
export function useDinner(ref: Ref) {
  const { code, dinnerId } = ref;
  const data = useQuery(api.dinners.get, ref);
  const [cookId, setCook] = useState(() => localStorage.getItem(key(dinnerId)) as Id<"cooks"> | null);
  const join = useMutation(api.dinners.join);
  const seen = useMutation(api.dinners.seen);
  const read = useAction(api.firecrawl.read);
  const fromText = useMutation(api.firecrawl.fromText);
  const add = useMutation(api.dinners.add);
  const remove = useMutation(api.dinners.remove);
  const edit = useMutation(api.dinners.edit);
  const editStep = useMutation(api.dinners.editStep);
  const setOwner = useMutation(api.dinners.setOwner);
  const share = useMutation(api.dinners.shareAnyway);
  const start = useMutation(api.dinners.start);
  const served = useMutation(api.dinners.served);
  const apply = useMutation(api.calls.apply);
  const undo = useMutation(api.calls.undo);
  const token = useAction(api.assemblyai.token);
  const schedule = useMutation(api.dinners.schedule);
  const roast = useMutation(api.dinners.roast);
  const update = useMutation(api.kitchens.update);
  const setOvens = useMutation(api.kitchens.set);
  const commit = useMutation(api.plan.commit);
  const samples = useQuery(api.firecrawl.samples, data?.dinner.status === "planning" ? ref : "skip");
  useEffect(() => {
    if (!cookId) {
      return;
    }
    const session = crypto.randomUUID();
    const beat = () => void seen({ code, dinnerId, cookId, session });
    beat();
    const timer = setInterval(beat, 15000);
    return () => clearInterval(timer);
  }, [code, dinnerId, cookId, seen]);
  const plan = data?.dishes.length && data.dinner.status === "planning" ? preview(data) : undefined;
  return {
    data,
    cookId,
    plan,
    samples,
    schedule: (serveAt: number) => schedule({ ...ref, serveAt }),
    roast: () => roast(ref),
    join: async (name: string) => {
      const id = await join({ ...ref, name });
      remember({ ...ref, cookId: id });
      setCook(id);
    },
    settings: async (settings: {
      name: string;
      shelves: number[];
      hobRings: number;
      preheatMin: number;
      shareWithinC: number;
    }) => {
      const { shelves, ...rest } = settings;
      await update({ code, ...rest });
      await setOvens({ code, shelves });
      await commit(ref);
    },
    read: (url: string) => read({ ...ref, url }),
    paste: async (title: string, text: string) =>
      add({ ...ref, recipeId: await fromText({ ...ref, title, text }) }),
    add: (recipeId: Id<"recipes">) => add({ ...ref, recipeId }),
    sample: (sample: number) => add({ ...ref, sample }),
    remove: (dishId: Id<"dishes">) => remove({ ...ref, dishId }),
    owner: (dishId: Id<"dishes">, id?: Id<"cooks">) => setOwner({ ...ref, dishId, cookId: id }),
    edit: (dishId: Id<"dishes">, name: string, holdMin: number) => edit({ ...ref, dishId, name, holdMin }),
    step: (step: Doc<"dishSteps">) =>
      editStep({
        ...ref,
        dishId: step.dishId,
        stepId: step._id,
        cookId: cookId!,
        sentence: step.sentence,
        minutes: step.minutes,
        tempC: step.tempC,
        place: step.place,
        handsOn: step.handsOn,
        isRest: step.isRest,
      }),
    share: (clashId: Id<"clashes">) => share({ ...ref, clashId }),
    start: () => start(ref),
    served: () => served(ref),
    mint: () => token(ref),
    undo: (callId: Id<"calls">) => undo({ ...ref, callId }),
    call: (
      args: Omit<Parameters<typeof apply>[0], "code" | "dinnerId" | "cookId" | "via"> & {
        via?: "tap" | "voice";
      },
    ) => apply({ ...ref, cookId: cookId!, via: "tap", ...args }),
  };
}
export type Kitchen = ReturnType<typeof useDinner>;

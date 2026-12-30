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
function remember(s: Session) {
  localStorage.setItem(key(s.dinnerId), s.cookId);
  return s;
}
export function useRoute() {
  const path = location.pathname,
    code = path.split("/")[2];
  const kitchen = useQuery(api.kitchens.byCode, code ? { code } : "skip");

  const sample = useAction(api.dinners.sample),
    createKitchen = useAction(api.kitchens.create),
    create = useMutation(api.dinners.create);
  const [failed, fail] = useState(false);
  const [demo, setDemo] = useState<Session>(),
    once = useRef(false);
  useEffect(() => {
    if (path === "/" && !once.current) {
      once.current = true;
      void sample({})
        .then((s) => setDemo(remember(s)))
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
  const join = useMutation(api.dinners.join),
    seen = useMutation(api.dinners.seen);
  const read = useAction(api.firecrawl.read),
    fromText = useMutation(api.firecrawl.fromText);
  const add = useMutation(api.dinners.add),
    remove = useMutation(api.dinners.remove),
    edit = useMutation(api.dinners.edit),
    editStep = useMutation(api.dinners.editStep),
    setOwner = useMutation(api.dinners.setOwner),
    share = useMutation(api.dinners.shareAnyway);
  const start = useMutation(api.dinners.start),
    served = useMutation(api.dinners.served),
    apply = useMutation(api.calls.apply),
    undo = useMutation(api.calls.undo),
    token = useAction(api.assemblyai.token);
  const schedule = useMutation(api.dinners.schedule),
    roast = useMutation(api.dinners.roast);
  const update = useMutation(api.kitchens.update),
    set = useMutation(api.kitchens.set),
    commit = useMutation(api.plan.commit);
  const samples = useQuery(api.firecrawl.samples, data?.dinner.status === "planning" ? ref : "skip");
  useEffect(() => {
    if (!cookId) return;
    const session = crypto.randomUUID(),
      beat = () => void seen({ code, dinnerId, cookId, session });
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
    settings: async (a: {
      name: string;
      shelves: number[];
      hobRings: number;
      preheatMin: number;
      shareWithinC: number;
    }) => {
      const { shelves, ...rest } = a;
      await update({ code, ...rest });
      await set({ code, shelves });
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
    step: (s: Doc<"dishSteps">) =>
      editStep({
        ...ref,
        dishId: s.dishId,
        stepId: s._id,
        cookId: cookId!,
        sentence: s.sentence,
        minutes: s.minutes,
        tempC: s.tempC,
        place: s.place,
        handsOn: s.handsOn,
        isRest: s.isRest,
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

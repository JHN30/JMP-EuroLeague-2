import { useLiveSearchParams } from "./useLiveSearchParams";

export function useProfileSection(sections) {
  const [params, setParams] = useLiveSearchParams();
  const section = sections.find(({ key }) => key === params.get("tab"))?.key ?? "overview";

  function setSection(key) {
    setParams((next) => {
      if (key === "overview") next.delete("tab");
      else next.set("tab", key);
      if (key !== "advanced") next.delete("scope");
      return next;
    });
  }

  return [section, setSection];
}

export function useProfileScope(labels) {
  const [params, setParams] = useLiveSearchParams();
  const requested = params.get("scope");
  const scope = Object.hasOwn(labels, requested) ? requested : null;
  function setScope(code) {
    setParams((next) => {
      next.set("scope", code);
      return next;
    });
  }
  return [scope, setScope];
}

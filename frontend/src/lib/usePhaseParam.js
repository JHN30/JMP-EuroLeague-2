import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useLiveSearchParams } from "./useLiveSearchParams";

// Archive-level phase selection lives in the `phase` URL search param so it
// survives a refresh and can be shared. Falls back to the RS-or-first phase
// once the phases list has loaded.
export function usePhaseParam(phases) {
  const [searchParams, setSearchParams] = useLiveSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const requested = searchParams.get("phase");
  const isValid = phases.some((phase) => phase.code === requested);
  const phaseCode = isValid ? requested : (phases.find((phase) => phase.code === "RS")?.code ?? phases[0]?.code);

  const phaseName = phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode;

  useEffect(() => {
    if (requested === null || isValid || !phaseCode) return;
    const current = new URL(window.location.href);
    if (current.searchParams.get("phase") !== requested) return;
    current.searchParams.set("phase", phaseCode);
    navigate({ pathname: current.pathname, search: current.search, hash: current.hash }, {
      replace: true,
      state: { ...location.state, phaseFallback: { requested, phaseName, phaseCode } },
    });
  }, [requested, isValid, phaseCode, phaseName, location.state, navigate]);

  function setPhaseCode(code, options) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      if (code) {
        next.set("phase", code);
      } else {
        next.delete("phase");
      }
      return next;
    }, options?.state?.phaseFallback ? { ...options, state: { ...options.state, phaseFallback: null } } : options);
  }

  return [phaseCode, setPhaseCode];
}

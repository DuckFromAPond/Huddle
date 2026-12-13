"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/** The open card lives in the URL (?card=id) */
export function useCardParam() {
  const cardId = useSearchParams().get("card");

  const openCard = useCallback((id: string) => {
    window.history.pushState(null, "", urlWithCard(id));
  }, []);

  const closeCard = useCallback(() => {
    window.history.replaceState(null, "", urlWithCard(null));
  }, []);

  return { cardId, openCard, closeCard };
}

/** Current URL with ?card set or removed; keeps other params and the #key. */
function urlWithCard(id: string | null): string {
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);

  if (id) {
    params.set("card", id);
  } else {
    params.delete("card");
  }

  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

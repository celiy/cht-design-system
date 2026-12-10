/**
 * Vue globals
 * This file is used to define the global types for the Vue application.
 */

import type { Directive } from "vue";
import type { RouteLocationNormalizedLoaded, Router } from "vue-router";
import type { AriaAttributes } from "@vue/runtime-dom";
import type { ProjectState } from "@base/project";
import type { ToastApi } from "../toast/toast";

type TooltipPlacement = "top" | "bottom" | "left" | "right" | "center";

/**
 * `vue-router` components are registered globally by the host app. The design
 * system has no runtime dependency on `vue-router`, so they are only typed
 * here to keep the templates type-safe whenever a router is present.
 */
type RouterComponents = {
    RouterLink: typeof import("vue-router").RouterLink;
    RouterView: typeof import("vue-router").RouterView;
};

type TooltipBinding =
    | string
    | {
          content: string;
          placement?: TooltipPlacement;
          html?: boolean;
          offset?: number;
          maxWidth?: string;
      };

type MovableAttributes = {
    movable?: boolean | string | number;
    "movable-id"?: string | number;
    movableId?: string | number;
    "movable-start-at"?: string;
    movableStartAt?: string;
};

declare module "vue" {
    interface ComponentCustomProperties {
        /**
         * Injected by `cht-base` (`projectPlugin`). Types match `cht-base/src/project.ts`.
         */
        $project: ProjectState;
        $toast: ToastApi;
        /**
         * Available when the host app registers vue-router (e.g. `cht-base`).
         */
        $router?: Router;
        $route?: RouteLocationNormalizedLoaded;
    }

    interface GlobalDirectives {
        vTooltip: Directive<HTMLElement, TooltipBinding>;
    }

    interface GlobalComponents extends RouterComponents {}
}

declare module "@vue/runtime-core" {
    interface ComponentCustomProperties {
        $project: ProjectState;
        $toast: ToastApi;
        $router?: Router;
        $route?: RouteLocationNormalizedLoaded;
    }

    interface GlobalDirectives {
        vTooltip: Directive<HTMLElement, TooltipBinding>;
    }

    interface GlobalComponents extends RouterComponents {}
}

/**
 * `data-*` and `movable*` attributes are valid HTML and are used as styling/behavior hooks by
 * the design system (e.g. `data-cht-toast`, `movable`, `movable-id`, `movable-start-at`).
 */
declare module "@vue/runtime-dom" {
    interface HTMLAttributes extends MovableAttributes {
        [key: `data-${string}`]: unknown;
    }
}

/**
 * `aria-*` and `movable*` attributes are valid on every element and component, but Vue only
 * type-checks components against their declared props. Vue does not normalize
 * `aria-*` names either, so they must be allowed here instead of as props.
 */
declare module "@vue/runtime-core" {
    interface ComponentCustomProps extends AriaAttributes, MovableAttributes {}
}

export {};

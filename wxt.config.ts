import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/auto-icons"],
  autoIcons: {
    baseIconPath: "assets/icons/icon.svg",
    sizes: [16, 32, 48, 128],
    developmentIndicator: false,
  },
  manifest: {
    permissions: ["activeTab", "scripting", "downloads", "tabs", "storage"],
    action: {
      default_title: "SnapPage — Screenshot",
    },
    name: "SnapPage - Full Page Screenshot & Capture",
    description:
      "Capture full-page, visible-area, or selected-region screenshots locally. Save PNG/JPG with smart names. No account or analytics.",
    homepage_url: "https://konabayev.com/snappage/",
    browser_specific_settings: {
      gecko: {
        id: "snappage@konabayev.com",
        strict_min_version: "109.0",
      },
      edge: {
        browser_action_next_to_addressbar: false,
      },
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: "Alt+Shift+S",
        },
        description: "Capture full page screenshot",
      },
    },
  },
});

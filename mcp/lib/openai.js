// OpenAI MCP Extensions display mode hints for the UI resources (ticket #142, spec #141).
// ChatGPT reads _meta["openai/ui"] on a UI resource's contents (github.com/openai/mcp-extensions docs/spec.md, "Display
// modes"); it is a hint the host may ignore, and other hosts (Claude) ignore the key. The builder page prefers full
// screen and the inline card view prefers inline; either may be shown both ways.
export const OPENAI_UI_FULLSCREEN = Object.freeze({'openai/ui': {preferredDisplayMode: 'fullscreen', availableDisplayModes: ['inline', 'fullscreen']}});
export const OPENAI_UI_INLINE = Object.freeze({'openai/ui': {preferredDisplayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen']}});

// The sidebar entrypoint (OpenAI MCP Extensions "Global Entrypoint", ticket #143): the tool carrying it shows in the
// ChatGPT desktop app's sidebar and opens its view full screen with {} as its arguments. Other hosts ignore the key.
export const OPENAI_GLOBAL_ENTRYPOINT = Object.freeze({'openai/ui': {entrypoints: [{type: 'global'}]}});

// The plugin's icon (assets/icon/book.svg), for the sidebar entry and the server: a small SVG as a data: URL.
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" rx="14" fill="#1E2124"/><g fill="none" stroke="#E2E5E8" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"><path d="M32 19c-4.5-3.2-10.5-4.2-17-3.5v30c6.5-.7 12.5.3 17 3.5c4.5-3.2 10.5-4.2 17-3.5v-30c-6.5-.7-12.5.3-17 3.5z"/><path d="M32 19v30"/></g></svg>';
export const ICONS = Object.freeze([{src: 'data:image/svg+xml;base64,' + Buffer.from(ICON_SVG).toString('base64'), mimeType: 'image/svg+xml', sizes: ['any']}]);

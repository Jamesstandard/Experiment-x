// Generated from Manus_connectors_available_in_this_session.md (catalog snapshot 24 Dec 2026).
// Logos: Simple Icons (CC0 marks, verified official brand glyphs) saved under public/logos.
// UIDs and endpoints are copied as returned by the catalog.
export interface CatalogConnector {
  name: string;
  slug: string;
  category: string;
  uid: string;
  type: string;
  endpoint: string;
  catalogStatus: 'enabled' | 'disabled';
  brandHex: string;
  logo: string;
}

export const CATALOG: CatalogConnector[] = [
  {
    "name": "Google Workspace",
    "slug": "google",
    "category": "Productivity & documents",
    "uid": "f8900a57-4bd7-46cc-83a3-5ebd2420a817",
    "type": "builtin",
    "endpoint": "—",
    "catalogStatus": "enabled",
    "brandHex": "4285F4",
    "logo": "/logos/google.svg"
  },
  {
    "name": "GitHub",
    "slug": "github",
    "category": "Productivity & documents",
    "uid": "bbb0df76-66bd-4a24-ae4f-2aac4750d90b",
    "type": "builtin",
    "endpoint": "—",
    "catalogStatus": "enabled",
    "brandHex": "181717",
    "logo": "/logos/github.svg"
  },
  {
    "name": "Notion",
    "slug": "notion",
    "category": "Productivity & documents",
    "uid": "9c27c684-2f4f-4d33-8fcf-51664ea15c00",
    "type": "mcp/http",
    "endpoint": "https://mcp.notion.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "000000",
    "logo": "/logos/notion.svg"
  },
  {
    "name": "Asana",
    "slug": "asana",
    "category": "Productivity & documents",
    "uid": "219459c8-f04d-41af-9a0d-6f9159bf9205",
    "type": "mcp/http",
    "endpoint": "https://mcp.asana.com/v2/mcp",
    "catalogStatus": "disabled",
    "brandHex": "F06A6A",
    "logo": "/logos/asana.svg"
  },
  {
    "name": "Linear",
    "slug": "linear",
    "category": "Productivity & documents",
    "uid": "982c169d-0c89-4dbd-95fd-30b49cc2f71e",
    "type": "mcp/http",
    "endpoint": "https://mcp.linear.app/mcp",
    "catalogStatus": "disabled",
    "brandHex": "5E6AD2",
    "logo": "/logos/linear.svg"
  },
  {
    "name": "Trello",
    "slug": "trello",
    "category": "Productivity & documents",
    "uid": "74ca40e3-a058-4e08-a879-f57a41eac4b2",
    "type": "mcp/http",
    "endpoint": "https://mcp.trello.com/v1",
    "catalogStatus": "disabled",
    "brandHex": "0052CC",
    "logo": "/logos/trello.svg"
  },
  {
    "name": "Dropbox",
    "slug": "dropbox",
    "category": "Productivity & documents",
    "uid": "8caf1f32-3c1e-4af7-81b9-7d24258d714d",
    "type": "mcp/http",
    "endpoint": "https://mcp.dropbox.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "0061FF",
    "logo": "/logos/dropbox.svg"
  },
  {
    "name": "Airtable",
    "slug": "airtable",
    "category": "Productivity & documents",
    "uid": "d669ca60-22cf-4e16-93d4-845071f9216c",
    "type": "mcp/http",
    "endpoint": "https://mcp.airtable.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "18BFFF",
    "logo": "/logos/airtable.svg"
  },
  {
    "name": "Atlassian",
    "slug": "atlassian",
    "category": "Productivity & documents",
    "uid": "74d21d62-2ba7-4840-a918-c8327db5c711",
    "type": "mcp/http",
    "endpoint": "https://mcp.atlassian.com/v1/mcp/authv2",
    "catalogStatus": "disabled",
    "brandHex": "0052CC",
    "logo": "/logos/atlassian.svg"
  },
  {
    "name": "ClickUp",
    "slug": "clickup",
    "category": "Productivity & documents",
    "uid": "e08b2bda-a4a6-488a-b397-c72f0923bdf4",
    "type": "mcp/http",
    "endpoint": "https://mcp.clickup.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "7B68EE",
    "logo": "/logos/clickup.svg"
  },
  {
    "name": "Box",
    "slug": "box",
    "category": "Productivity & documents",
    "uid": "075d1845-4c4e-4d30-bb83-139b97c81ccf",
    "type": "mcp/http",
    "endpoint": "https://mcp.box.com/",
    "catalogStatus": "disabled",
    "brandHex": "0061D5",
    "logo": "/logos/box.svg"
  },
  {
    "name": "Coda",
    "slug": "coda",
    "category": "Productivity & documents",
    "uid": "741580d1-26c7-40b6-8a77-8294b102be00",
    "type": "mcp/http",
    "endpoint": "https://coda.io/apis/mcp",
    "catalogStatus": "disabled",
    "brandHex": "F46A54",
    "logo": "/logos/coda.svg"
  },
  {
    "name": "Gmail",
    "slug": "gmail",
    "category": "Email, calendar & meetings",
    "uid": "9444d960-ab7e-450f-9cb9-b9467fb0adda",
    "type": "builtin",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "EA4335",
    "logo": "/logos/gmail.svg"
  },
  {
    "name": "Google Calendar",
    "slug": "googlecalendar",
    "category": "Email, calendar & meetings",
    "uid": "dd5abf31-7ad3-4c0b-9b9a-f0a576645baf",
    "type": "builtin",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "4285F4",
    "logo": "/logos/googlecalendar.svg"
  },
  {
    "name": "Zoom",
    "slug": "zoom",
    "category": "Email, calendar & meetings",
    "uid": "88dce3b9-7487-4709-a745-4ac64768e4d3",
    "type": "mcp/http",
    "endpoint": "https://mcp.zoom.us/mcp/zoom/streamable",
    "catalogStatus": "disabled",
    "brandHex": "0B5CFF",
    "logo": "/logos/zoom.svg"
  },
  {
    "name": "Calendly",
    "slug": "calendly",
    "category": "Email, calendar & meetings",
    "uid": "3979b4b3-7e02-4eee-b9e1-746af9cb54d7",
    "type": "mcp/http",
    "endpoint": "https://mcp.calendly.com",
    "catalogStatus": "disabled",
    "brandHex": "006BFF",
    "logo": "/logos/calendly.svg"
  },
  {
    "name": "HubSpot",
    "slug": "hubspot",
    "category": "Sales & support",
    "uid": "b389f747-6221-41aa-9dbb-732a97a02ea6",
    "type": "mcp/http",
    "endpoint": "https://mcp.hubspot.com",
    "catalogStatus": "disabled",
    "brandHex": "FF7A59",
    "logo": "/logos/hubspot.svg"
  },
  {
    "name": "Intercom",
    "slug": "intercom",
    "category": "Sales & support",
    "uid": "73f5f556-978a-4f8a-85b3-ef2eec4473e5",
    "type": "mcp/http",
    "endpoint": "https://mcp.intercom.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "6AFDEF",
    "logo": "/logos/intercom.svg"
  },
  {
    "name": "Zapier",
    "slug": "zapier",
    "category": "Sales & support",
    "uid": "433d2fe0-e56d-42b2-8625-9996eab0bb1d",
    "type": "mcp/http",
    "endpoint": "https://mcp.zapier.com/api/v1/connect",
    "catalogStatus": "disabled",
    "brandHex": "FF4F00",
    "logo": "/logos/zapier.svg"
  },
  {
    "name": "Vercel",
    "slug": "vercel",
    "category": "Developer & cloud",
    "uid": "a50c5d31-af5e-4e01-a992-057663a7ee1f",
    "type": "mcp/http",
    "endpoint": "https://mcp.vercel.com",
    "catalogStatus": "disabled",
    "brandHex": "000000",
    "logo": "/logos/vercel.svg"
  },
  {
    "name": "Netlify",
    "slug": "netlify",
    "category": "Developer & cloud",
    "uid": "33c38b91-a09b-422d-9137-d26c8df22f1b",
    "type": "mcp/stdio",
    "endpoint": "npx",
    "catalogStatus": "disabled",
    "brandHex": "000000",
    "logo": "/logos/netlify.svg"
  },
  {
    "name": "Supabase",
    "slug": "supabase",
    "category": "Developer & cloud",
    "uid": "84ab78ef-139c-48ff-acd4-cba718b8a484",
    "type": "mcp/http",
    "endpoint": "https://mcp.supabase.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "3FCF8E",
    "logo": "/logos/supabase.svg"
  },
  {
    "name": "Sentry",
    "slug": "sentry",
    "category": "Developer & cloud",
    "uid": "838d5e1c-7dd4-4782-9429-c459126707c7",
    "type": "mcp/http",
    "endpoint": "https://mcp.sentry.dev/mcp",
    "catalogStatus": "disabled",
    "brandHex": "362D59",
    "logo": "/logos/sentry.svg"
  },
  {
    "name": "Datadog",
    "slug": "datadog",
    "category": "Developer & cloud",
    "uid": "ff8a9823-3cd9-48e9-a98d-97a91d8647ba",
    "type": "mcp/http",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "632CA6",
    "logo": "/logos/datadog.svg"
  },
  {
    "name": "Cloudflare",
    "slug": "cloudflare",
    "category": "Developer & cloud",
    "uid": "52501e3d-5390-489a-aa5f-8b9bed9f3fa3",
    "type": "mcp/http",
    "endpoint": "https://mcp.cloudflare.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "F38020",
    "logo": "/logos/cloudflare.svg"
  },
  {
    "name": "Buildkite",
    "slug": "buildkite",
    "category": "Developer & cloud",
    "uid": "a296c0bf-9c02-445c-a20f-876f91f1d6a0",
    "type": "mcp/http",
    "endpoint": "https://mcp.buildkite.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "14CC80",
    "logo": "/logos/buildkite.svg"
  },
  {
    "name": "Stripe",
    "slug": "stripe",
    "category": "Finance & commerce",
    "uid": "29986b52-7cbb-4d5e-9263-dd0abacaf28d",
    "type": "mcp/http",
    "endpoint": "https://mcp.stripe.com",
    "catalogStatus": "disabled",
    "brandHex": "635BFF",
    "logo": "/logos/stripe.svg"
  },
  {
    "name": "PayPal for Business",
    "slug": "paypal",
    "category": "Finance & commerce",
    "uid": "e90398ef-c17d-46e8-86d6-0bd98642cbbb",
    "type": "mcp/http",
    "endpoint": "https://mcp.paypal.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "002991",
    "logo": "/logos/paypal.svg"
  },
  {
    "name": "Shopify",
    "slug": "shopify",
    "category": "Finance & commerce",
    "uid": "8b81dcd8-d524-48ff-8360-7065e3088f57",
    "type": "builtin",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "7AB55C",
    "logo": "/logos/shopify.svg"
  },
  {
    "name": "Xero",
    "slug": "xero",
    "category": "Finance & commerce",
    "uid": "7c635638-0b9f-40f4-b5c8-6f2762416d79",
    "type": "mcp/stdio",
    "endpoint": "npx",
    "catalogStatus": "disabled",
    "brandHex": "13B5EA",
    "logo": "/logos/xero.svg"
  },
  {
    "name": "Coinbase",
    "slug": "coinbase",
    "category": "Finance & commerce",
    "uid": "db882676-3cd2-4938-86dc-331a4adf0f71",
    "type": "mcp/http",
    "endpoint": "https://agents.coinbase.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "0052FF",
    "logo": "/logos/coinbase.svg"
  },
  {
    "name": "Square",
    "slug": "square",
    "category": "Finance & commerce",
    "uid": "582a5438-2a3d-4ea7-9300-2a991cb06bc4",
    "type": "mcp/sse",
    "endpoint": "https://mcp.squareup.com/sse",
    "catalogStatus": "disabled",
    "brandHex": "3E4348",
    "logo": "/logos/square.svg"
  },
  {
    "name": "Brex",
    "slug": "brex",
    "category": "Finance & commerce",
    "uid": "4bf6821f-b5e5-48a3-829e-b599d901047d",
    "type": "mcp/http",
    "endpoint": "https://api.brex.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "212121",
    "logo": "/logos/brex.svg"
  },
  {
    "name": "Anthropic",
    "slug": "anthropic",
    "category": "AI & creative",
    "uid": "815b5a30-463e-4662-8da7-081e3b5dfc7d",
    "type": "api",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "191919",
    "logo": "/logos/anthropic.svg"
  },
  {
    "name": "Google Gemini",
    "slug": "googlegemini",
    "category": "AI & creative",
    "uid": "4157dedf-1326-4be8-9295-51416c7dba62",
    "type": "api",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "8E75B2",
    "logo": "/logos/googlegemini.svg"
  },
  {
    "name": "Perplexity",
    "slug": "perplexity",
    "category": "AI & creative",
    "uid": "2a574fdc-89ab-4ad7-b334-e2c156201b6f",
    "type": "api",
    "endpoint": "—",
    "catalogStatus": "disabled",
    "brandHex": "1FB8CD",
    "logo": "/logos/perplexity.svg"
  },
  {
    "name": "ElevenLabs",
    "slug": "elevenlabs",
    "category": "AI & creative",
    "uid": "9effa626-1855-441a-94c9-2335aeb3026c",
    "type": "mcp/stdio",
    "endpoint": "uvx",
    "catalogStatus": "disabled",
    "brandHex": "000000",
    "logo": "/logos/elevenlabs.svg"
  },
  {
    "name": "Wolfram",
    "slug": "wolfram",
    "category": "Research & maps",
    "uid": "96ffd426-74b8-4853-8a3c-3257eada8738",
    "type": "mcp/http",
    "endpoint": "https://agenttools.wolfram.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "DD1100",
    "logo": "/logos/wolfram.svg"
  },
  {
    "name": "Google Maps",
    "slug": "googlemaps",
    "category": "Research & maps",
    "uid": "f0fe31ba-4280-4df6-84cc-5cd2a6012e25",
    "type": "mcp/http",
    "endpoint": "https://mapstools.googleapis.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "4285F4",
    "logo": "/logos/googlemaps.svg"
  },
  {
    "name": "AllTrails",
    "slug": "alltrails",
    "category": "Research & maps",
    "uid": "0f3fdcbd-000f-432e-b41c-80af5e502424",
    "type": "mcp/http",
    "endpoint": "https://www.alltrails.com/mcp",
    "catalogStatus": "disabled",
    "brandHex": "142800",
    "logo": "/logos/alltrails.svg"
  }
];

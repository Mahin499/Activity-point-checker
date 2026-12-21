export const endpoint=process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT||"";
export const projectId=process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID||"";
export const site = process.env.NEXT_PUBLIC_SITE_URL || "";
export const configured=!!projectId && /^https:\/\/[\w.-]+\/v1$/.test(endpoint) && /^(?:https:\/\/[\w.-]+|http:\/\/(?:localhost|127\.0\.0\.1))(:\d+)?\/?$/.test(site);
export const bucketId="certificates";
export const databaseId="pointup";

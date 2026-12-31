// For a profile page's reads that start before the player or team is known to exist.

// Match the season API's validIdentity after codeFromSegment has uppercased the key.
export const isEntityKey = (key) => /^[A-Z0-9]{1,128}$/.test(key);

// Keep React Query's three retries unless the API rejected the request or could not find the profile.
export const retryProfileRead = (failures, error) => {
  const status = error?.response?.status;
  return status !== 400 && status !== 404 && failures < 3;
};

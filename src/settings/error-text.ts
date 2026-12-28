// An error from the main process, in its own words.
export const errorText = (error: unknown) =>
  // Electron puts "Error invoking remote method '…': Error: " before the message.
  (error instanceof Error ? error.message : String(error)).replace(
    /^Error invoking .*?: \w+: /,
    '',
  );

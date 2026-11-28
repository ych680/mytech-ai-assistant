    // Only the loopback TEST transport defines these status/code pairs.
    const localHttpFailures = new Map([
      ["MODEL_OUTPUT_VALIDATION_FAILED", { status: 502, message: "The response could not be validated. No recommendation was shown." }],
      ["TEST_UPSTREAM_ERROR", { status: 502, message: "The AI service request failed. Please try again." }],
      ["TEST_REQUEST_TIMEOUT", { status: 504, message: "The local server timed out waiting for the AI service. Please try again." }]
    ]);

    function localErrorMessage(error) {
      const failure = localHttpFailures.get(error.localCode);
      if (failure && failure.status === error.status) return failure.message;
      if (error.status >= 500) return "The local service could not complete this request. Please try again.";
      if (error.message === "MODEL_TIMEOUT") return "The browser timed out waiting for a response. Please try again.";
      return null;
    }

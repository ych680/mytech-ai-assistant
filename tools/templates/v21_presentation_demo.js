    let studyReply = null;

    function clearStudyReply() {
      if (!studyReply) return;
      studyReply.button.disabled = true;
      studyReply.button.remove();
      studyReply = null;
    }

    function canOfferStudyReply(guard, message) {
      const context = demoClarificationContext(guard, message);
      return context?.category === "Laptop" && context.missingFields.length === 2;
    }

    function refreshStudyReply() {
      if (!studyReply) return;
      const { button, guard, message, version, chatId } = studyReply;
      if (version !== requestVersion || chatId !== fastGptChatId || !canOfferStudyReply(guard, message)) {
        clearStudyReply();
        return;
      }
      button.hidden = isGenerating;
      button.disabled = isGenerating || !datasetReady || !testConnectionAvailable() || inputElement.value.length > 0;
    }

    // Both call sites follow completed clarification validation or the existing local fallback.
    function offerStudyReply(guard, message, version) {
      if (!canOfferStudyReply(guard, message)) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "recovery-button";
      button.textContent = "¥6,000 · Study & Office";
      button.addEventListener("click", () => {
        refreshStudyReply();
        if (studyReply?.button !== button || button.disabled) return;
        clearStudyReply();
        inputElement.value = "My maximum budget is RMB 6000, mainly for study and office work.";
        autoResizeInput();
        sendMessage();
      });
      studyReply = { button, guard, message, version, chatId: fastGptChatId };
      refreshStudyReply();
      messagesElement.appendChild(button);
      scrollToNewest();
    }

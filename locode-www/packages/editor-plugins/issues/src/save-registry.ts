export class IssueSaveRegistry {
  private handler: (() => void | Promise<void>) | undefined;

  register(handler: () => void | Promise<void>) {
    this.handler = handler;
    return () => {
      if (this.handler === handler) this.handler = undefined;
    };
  }

  async saveActive() {
    await this.handler?.();
  }
}

import "./mapLoading.css";

/** Covers world replacement synchronously, then fades only after a complete frame. */
export default class MapLoading {
  private readonly element = document.createElement("div");
  private readonly title = document.createElement("h1");
  private readonly status = document.createElement("p");

  constructor() {
    this.element.className = "mapLoading";
    this.element.setAttribute("role", "status");
    this.element.setAttribute("aria-live", "polite");
    this.element.setAttribute("aria-hidden", "true");
    const eyebrow = document.createElement("span");
    eyebrow.textContent = "ON THE PATH";
    this.status.textContent = "Preparing your surroundings…";
    this.element.append(eyebrow, this.title, this.status);
    document.body.append(this.element);
  }

  show(name: string) {
    this.title.textContent = name;
    this.status.textContent = "Preparing your surroundings…";
    this.element.setAttribute("aria-hidden", "false");
    this.element.classList.add("mapLoadingActive");
  }

  fail() { this.status.textContent = "The area could not be loaded. Please refresh to reconnect."; }

  hide(immediate = false) {
    this.element.style.transitionDuration = immediate ? "0s" : "350ms";
    this.element.classList.remove("mapLoadingActive");
    this.element.setAttribute("aria-hidden", "true");
  }
}

import { Component, createRef, type ReactElement } from "react";

type Props = { children: ReactElement | null | false | undefined };
type State = {
  content: Props["children"];
  leaving: boolean;
  generation: number;
};

// Keep just the last painted layer for its exit. The action and focus
// restoration never have to wait for the animation.
export class Presence extends Component<Props, State> {
  state: State = { content: null, leaving: false, generation: 0 };
  private layer = createRef<HTMLDivElement>();

  static getDerivedStateFromProps({ children }: Props, state: State) {
    if (children)
      return {
        content: children,
        leaving: false,
        generation: state.generation + Number(state.leaving),
      };
    return state.content ? { leaving: true } : null;
  }

  componentDidUpdate(previous: Props) {
    if (!previous.children || this.props.children) return;
    const element = this.layer.current?.firstElementChild;
    if (element instanceof HTMLDialogElement) element.close();
    const animations = element?.getAnimations() ?? [];
    const generation = this.state.generation;
    const remove = () => {
      if (this.state.leaving && this.state.generation === generation)
        this.setState({ content: null, leaving: false });
    };
    if (animations.length)
      void Promise.allSettled(animations.map((a) => a.finished)).then(remove);
    else remove();
  }

  render() {
    const { content, leaving, generation } = this.state;
    return content ? (
      <div
        className="motion-layer"
        key={generation}
        ref={this.layer}
        inert={leaving}
      >
        {content}
      </div>
    ) : null;
  }
}

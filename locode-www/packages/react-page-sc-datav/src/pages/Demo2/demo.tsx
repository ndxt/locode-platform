import { useEffect } from "react";
import styled from "styled-components";
import { useConfigStore } from "./stores";
import Map from "./map";
import Panel from "./panel";

const Wrapper = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 100%;
`;

export default function Index() {
  useEffect(() => {
    return useConfigStore.getState().reset();
  }, []);
  return (
    <Wrapper>
      <Map />
      <Panel />
    </Wrapper>
  );
}

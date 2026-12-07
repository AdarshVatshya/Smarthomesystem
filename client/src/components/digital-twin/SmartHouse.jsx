import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  OrbitControls,
  ContactShadows,
  RoundedBox,
  Text
} from "@react-three/drei";
import * as THREE from "three";

function Block({
  position = [0, 0, 0],
  size = [1, 1, 1],
  color = "#94a3b8",
  radius = 0.035,
  rotation = [0, 0, 0]
}) {
  return (
    <RoundedBox
      args={size}
      radius={radius}
      smoothness={3}
      position={position}
      rotation={rotation}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        color={color}
        roughness={0.72}
      />
    </RoundedBox>
  );
}

function Floor({ position, size, color }) {
  return (
    <Block
      position={position}
      size={size}
      color={color}
      radius={0.015}
    />
  );
}

function Sofa() {
  return (
    <group position={[-3.1, 0, -1.9]}>
      <Block position={[0,.3,0]}
        size={[2.7,.45,1.05]} color="#526b78" />
      <Block position={[0,.85,-.43]}
        size={[2.7,.85,.25]} color="#607d8b" />
      <Block position={[-1.25,.6,0]}
        size={[.25,.65,1.05]} color="#526b78" />
      <Block position={[1.25,.6,0]}
        size={[.25,.65,1.05]} color="#526b78" />

      {[-.76,0,.76].map((x,i) => (
        <Block key={i}
          position={[x,.58,.02]}
          size={[.73,.2,.75]}
          color="#78909c" />
      ))}

      <Block position={[-.8,.94,-.19]}
        size={[.48,.48,.18]}
        color="#e0a95c"
        rotation={[0,0,.15]} />

      <Block position={[.8,.94,-.19]}
        size={[.48,.48,.18]}
        color="#d6d3d1"
        rotation={[0,0,-.15]} />
    </group>
  );
}

function CoffeeTable() {
  return (
    <group position={[-3.1,0,.1]}>
      <Block position={[0,.4,0]}
        size={[1.6,.12,.85]} color="#9a6b43" />

      {[-.65,.65].map(x =>
        [-.3,.3].map(z => (
          <Block key={`${x}-${z}`}
            position={[x,.19,z]}
            size={[.08,.38,.08]}
            color="#292524" />
        ))
      )}

      <Block position={[.25,.49,0]}
        size={[.35,.05,.45]} color="#164e63" />

      <mesh position={[-.35,.53,0]} castShadow>
        <cylinderGeometry args={[.13,.1,.2,24]} />
        <meshStandardMaterial color="#e7e5e4" />
      </mesh>
    </group>
  );
}

function Television() {
  return (
    <group position={[-3.1,0,2.15]}>
      <Block position={[0,.28,0]}
        size={[2.6,.5,.65]} color="#8b6548" />

      <Block position={[0,.98,0]}
        size={[2.05,1.1,.12]} color="#111827" />

      <Block position={[0,.98,-.07]}
        size={[1.92,.97,.02]} color="#172e42" />

      <Block position={[0,.43,0]}
        size={[.5,.1,.35]} color="#292524" />
    </group>
  );
}

function Bed() {
  return (
    <group position={[2.4,0,-1.15]}>
      <Block position={[0,.27,0]}
        size={[2.35,.45,3.15]} color="#906c4c" />

      <Block position={[0,.59,0]}
        size={[2.2,.35,2.95]} color="#e7e5e4" />

      <Block position={[0,.95,-1.48]}
        size={[2.4,1.4,.18]} color="#6b5140" />

      <Block position={[0,.82,.35]}
        size={[2.24,.16,2.1]} color="#446b82" />

      <Block position={[0,.93,1.17]}
        size={[2.24,.09,.48]} color="#8ca6b7" />

      {[-.56,.56].map(x => (
        <Block key={x}
          position={[x,.88,-.98]}
          size={[.92,.22,.55]}
          color="#f5f5f4" />
      ))}
    </group>
  );
}

function Nightstand({ position }) {
  return (
    <group position={position}>
      <Block position={[0,.35,0]}
        size={[.65,.7,.65]} color="#9a795b" />

      <Block position={[0,.44,.34]}
        size={[.22,.045,.05]} color="#d6d3d1" />

      <mesh position={[0,.91,0]}>
        <cylinderGeometry args={[.13,.25,.35,24]} />
        <meshStandardMaterial color="#e7d7b8" />
      </mesh>

      <Block position={[0,.73,0]}
        size={[.06,.2,.06]} color="#78716c" />
    </group>
  );
}

function Plant({ position }) {
  return (
    <group position={position}>
      <mesh position={[0,.24,0]} castShadow>
        <cylinderGeometry args={[.28,.2,.48,24]} />
        <meshStandardMaterial color="#b59b7c" />
      </mesh>

      {Array.from({length:7},(_,i) => {
        const angle = i * Math.PI * 2 / 7;

        return (
          <mesh key={i}
            position={[
              Math.cos(angle)*.18,
              .65+(i%3)*.12,
              Math.sin(angle)*.18
            ]}
            rotation={[.3,angle,.4]}
            castShadow>
            <sphereGeometry args={[.22,16,16]} />
            <meshStandardMaterial color="#39734b" />
          </mesh>
        );
      })}
    </group>
  );
}

function SmartLight({ position, on, onToggle, enabled }) {
  return (
    <group position={position}
      onClick={event => {
        event.stopPropagation();
        if(enabled) onToggle();
      }}>
      <mesh castShadow>
        <cylinderGeometry args={[.32,.38,.14,32]} />
        <meshStandardMaterial
          color={on ? "#fff1b8" : "#94a3b8"}
          emissive={on ? "#ffd56a" : "#000000"}
          emissiveIntensity={on ? 2.2 : 0}
        />
      </mesh>

      {on && (
        <pointLight
          color="#ffd78a"
          intensity={22}
          distance={6}
          decay={2}
          position={[0,-.2,0]}
        />
      )}
    </group>
  );
}

function CeilingFan({ on, onToggle, enabled }) {
  const blades = useRef();

  useFrame((_,delta) => {
    if(on && blades.current) {
      blades.current.rotation.y += delta * 8;
    }
  });

  return (
    <group position={[-3.1,2.9,.15]}
      onClick={event => {
        event.stopPropagation();
        if(enabled) onToggle();
      }}>

      <Block position={[0,.16,0]}
        size={[.09,.35,.09]} color="#94a3b8" />

      <group ref={blades}>
        <mesh>
          <cylinderGeometry args={[.23,.23,.17,32]} />
          <meshStandardMaterial color="#d6d3d1" />
        </mesh>

        {[0,1,2].map(i => (
          <group key={i}
            rotation={[0,i*Math.PI*2/3,0]}>
            <Block position={[.63,0,0]}
              size={[1.05,.055,.27]}
              color="#b38a61" />
          </group>
        ))}
      </group>
    </group>
  );
}

function SmartDoor({ open, onToggle, enabled }) {
  const hinge = useRef();

  useFrame((_,delta) => {
    if(hinge.current) {
      hinge.current.rotation.y = THREE.MathUtils.damp(
        hinge.current.rotation.y,
        open ? -Math.PI/2 : 0,
        5,
        delta
      );
    }
  });

  return (
    <group position={[.05,0,3.1]}
      onClick={event => {
        event.stopPropagation();
        if(enabled) onToggle();
      }}>

      <Block position={[-.72,1.15,0]}
        size={[.13,2.3,.2]} color="#554337" />

      <Block position={[.72,1.15,0]}
        size={[.13,2.3,.2]} color="#554337" />

      <Block position={[0,2.3,0]}
        size={[1.55,.15,.2]} color="#554337" />

      <group ref={hinge} position={[-.65,0,0]}>
        <Block position={[.65,1.1,0]}
          size={[1.3,2.2,.12]} color="#916644" />

        <Block position={[1.13,1.05,.1]}
          size={[.13,.1,.15]}
          color={open ? "#34d399" : "#ef4444"} />
      </group>
    </group>
  );
}

function RoomLabel({ position, children }) {
  return (
    <Text
      position={position}
      rotation={[-Math.PI/2,0,0]}
      fontSize={.22}
      color="#dbeafe"
      anchorX="center"
      anchorY="middle"
    >
      {children}
    </Text>
  );
}

function HouseModel({ telemetry, onToggle, enabled }) {
  const t = telemetry || {};

  return (
    <group>
      <Floor position={[0,-.25,0]}
        size={[11.5,.5,7.5]} color="#26374a" />

      <Floor position={[-2.8,.02,0]}
        size={[5.4,.12,6.8]} color="#b79573" />

      <Floor position={[2.8,.02,0]}
        size={[5.4,.12,6.8]} color="#a88c70" />

      {Array.from({length:16},(_,i) => (
        <Block key={i}
          position={[-5.3+i*.7,.086,0]}
          size={[.014,.006,6.8]}
          color="#826b55" radius={.001} />
      ))}

      <Block position={[0,1.45,-3.4]}
        size={[11,.2+2.7,.18]} color="#c7cdd2" />

      <Block position={[-5.5,1.45,0]}
        size={[.18,2.9,6.8]} color="#c7cdd2" />

      <Block position={[5.5,.65,0]}
        size={[.18,1.3,6.8]} color="#b4bdc5" />

      <Block position={[0,1.2,-1.65]}
        size={[.18,2.4,3.5]} color="#d1d5db" />

      <Block position={[-3.1,.11,.1]}
        size={[3.6,.035,2.6]} color="#d6c6b2" />

      <Block position={[2.4,.11,-.6]}
        size={[3.7,.035,4.4]} color="#c9b8a4" />

      <Sofa />
      <CoffeeTable />
      <Television />
      <Bed />

      <Nightstand position={[.8,0,-2.1]} />
      <Nightstand position={[4,0,-2.1]} />

      <Plant position={[-4.8,0,2.5]} />
      <Plant position={[4.7,0,2.6]} />

      <Block position={[4.8,1,-1]}
        size={[.85,2,2.4]} color="#87694e" />

      <SmartLight
        position={[-3.1,3.1,-1.5]}
        on={t.light}
        enabled={enabled}
        onToggle={() => onToggle("light")}
      />

      <SmartLight
        position={[2.4,3.1,-.8]}
        on={t.bedroom}
        enabled={enabled}
        onToggle={() => onToggle("bedroom")}
      />

      <CeilingFan
        on={t.fan}
        enabled={enabled}
        onToggle={() => onToggle("fan")}
      />

      <SmartDoor
        open={t.door}
        enabled={enabled}
        onToggle={() => onToggle("door")}
      />

      <RoomLabel position={[-3,.12,3]}>
        LIVING ROOM
      </RoomLabel>

      <RoomLabel position={[3,.12,3]}>
        BEDROOM
      </RoomLabel>

      <mesh position={[-5.2,.14,-3]}>
        <sphereGeometry args={[.09,16,16]} />
        <meshStandardMaterial
          color={t.motion ? "#34d399" : "#64748b"}
          emissive={t.motion ? "#34d399" : "#000000"}
          emissiveIntensity={1.5}
        />
      </mesh>
    </group>
  );
}

export default function SmartHouse({
  telemetry,
  onToggle,
  enabled
}) {
  return (
    <div className="twin-viewport">
      <Canvas
        shadows
        dpr={[1,1.5]}
        camera={{
          position:[12,11,14],
          fov:42
        }}
        gl={{antialias:true}}
      >
        <color attach="background" args={["#080f1b"]} />

        <ambientLight intensity={1.1} />

        <hemisphereLight
          args={["#dbeafe","#78654f",1.5]}
        />

        <directionalLight
          position={[5,12,7]}
          intensity={2.2}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
        />

        <HouseModel
          telemetry={telemetry}
          onToggle={onToggle}
          enabled={enabled}
        />

        <ContactShadows
          position={[0,-.51,0]}
          opacity={.5}
          scale={20}
          blur={2.5}
          far={6}
        />

        <OrbitControls
          makeDefault
          target={[0,.7,0]}
          enableDamping
          minDistance={8}
          maxDistance={28}
          maxPolarAngle={Math.PI/2.05}
        />
      </Canvas>

      <div className="twin-overlay">
        <span className="twin-dot" />
        {enabled ? "LIVE DIGITAL TWIN" : "DEVICE OFFLINE"}
      </div>

      <div className="twin-instructions">
        Drag to rotate | Scroll to zoom | Click appliances
      </div>
    </div>
  );
}

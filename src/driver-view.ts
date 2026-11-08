/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export type DriverSide = "left" | "right";
export const DRIVER_FORWARD_DROP = .35;
interface ViewCar { id: string; width: number; length: number; height: number }

/** Shared by the visible car mesh and the driver's camera, in the same local coordinates. */
export function cabinGeometry(car: ViewCar) {
  const suv = car.id === "suv", sedan = car.id === "sedan";
  const roofY = car.height - .055;
  const greenhouseBottom = suv ? 1 : .88;
  const greenhouseLength = car.length * (sedan ? .57 : .49);
  const greenhouseZ = car.length * (sedan ? -.05 : -.035);
  const hoodLength = car.length * (sedan ? .27 : suv ? .26 : .25);
  // Package the seated driver, controls and windscreen together. These are
  // representative training-car dimensions, not a particular production car.
  const seatBackZ = sedan ? -car.length * .108 : greenhouseZ - greenhouseLength * .23;
  const roofFrontZ = sedan ? car.length * .075 : seatBackZ + .98;
  const roofRearZ = sedan ? -car.length * .225 : greenhouseZ - greenhouseLength * .40;
  return {
    roofY, greenhouseBottom, greenhouseLength, greenhouseZ,
    greenhouseHeight: Math.max(.37, roofY - greenhouseBottom),
    greenhouseWidth: car.width * (suv ? .78 : .80),
    hoodLength, hoodZ: car.length * .5 - hoodLength * .54,
    hoodThickness: suv ? .24 : .19,
    hoodTop: (suv ? .76 : .72) + (suv ? .5 : .44) / 2,
    seatBackZ,
    eyeZ: seatBackZ + .28,
    wheelZ: seatBackZ + .28 + .65,
    wheelY: roofY - .26 - .34,
    roofFrontZ, roofRearZ,
    roofLength: roofFrontZ - roofRearZ,
    roofZ: (roofFrontZ + roofRearZ) / 2,
    roofCrown: sedan ? .045 : .02,
    aPillarZ: greenhouseZ + greenhouseLength * (sedan ? .50 : .42),
    bPillarZ: seatBackZ - .04,
    cPillarZ: greenhouseZ - greenhouseLength * (sedan ? .50 : .45),
    dashboardZ: greenhouseZ + greenhouseLength * (sedan ? .50 : .42) - .14,
    eyeHeight: roofY - .26,
  };
}

export function driverEyeLocal(car: ViewCar, side: DriverSide) {
  const cabin = cabinGeometry(car);
  return { x: (side === "left" ? 1 : -1) * car.width * .19, y: cabin.eyeHeight, z: cabin.eyeZ };
}

export function driverViewPose(car: ViewCar, side: DriverSide, pose: { x: number; z: number; heading: number }) {
  const eye = driverEyeLocal(car, side);
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const x = pose.x + c * eye.x + s * eye.z, z = pose.z - s * eye.x + c * eye.z;
  return { eye: { x, y: eye.y, z }, target: { x: x + s * 10, y: eye.y - DRIVER_FORWARD_DROP, z: z + c * 10 } };
}

/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
export type DriverSide = "left" | "right";
interface ViewCar { id: string; width: number; length: number; height: number }

/** Shared by the visible car mesh and the driver's camera, in the same local coordinates. */
export function cabinGeometry(car: ViewCar) {
  const suv = car.id === "suv", sedan = car.id === "sedan";
  const roofY = car.height - .055;
  const greenhouseBottom = suv ? 1 : .94;
  const greenhouseLength = car.length * (sedan ? .43 : suv ? .46 : .45);
  const greenhouseZ = car.length * (sedan ? -.055 : -.035);
  const hoodLength = car.length * (sedan ? .29 : suv ? .26 : .25);
  return {
    roofY, greenhouseBottom, greenhouseLength, greenhouseZ,
    greenhouseHeight: Math.max(.37, roofY - greenhouseBottom),
    greenhouseWidth: car.width * (suv ? .78 : .73),
    hoodLength, hoodZ: car.length * .5 - hoodLength * .54,
    hoodThickness: suv ? .24 : .19,
    hoodTop: (suv ? .76 : .72) + (suv ? .5 : .44) / 2,
    seatBackZ: greenhouseZ - greenhouseLength * .07,
    dashboardZ: greenhouseZ + greenhouseLength * .38,
    eyeHeight: roofY - .18,
  };
}

export function driverEyeLocal(car: ViewCar, side: DriverSide) {
  const cabin = cabinGeometry(car);
  return { x: (side === "left" ? 1 : -1) * car.width * .19, y: cabin.eyeHeight, z: cabin.seatBackZ + .2 };
}

export function driverViewPose(car: ViewCar, side: DriverSide, pose: { x: number; z: number; heading: number }) {
  const eye = driverEyeLocal(car, side);
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const x = pose.x + c * eye.x + s * eye.z, z = pose.z - s * eye.x + c * eye.z;
  return { eye: { x, y: eye.y, z }, target: { x: x + s * 10, y: eye.y - .8, z: z + c * 10 } };
}

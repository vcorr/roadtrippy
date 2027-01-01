# RoadTrippy in the car

A trial: does a weather app of our own appear, draw and read well on Android Auto? It shows one saved drive
(Kajaani → Tampere, 1 January 2027, leaving 12:00), labelled as an example. Nothing in it is live.

Build with Java 17+, Gradle 8.14 and the Android SDK (`ANDROID_HOME`, platform 36):

    gradle testReleaseUnitTest assembleRelease

The tests leave pictures of the map in `app/build/picture-*.png`; the app is `app/build/outputs/apk/release/app-release.apk`.
Android Auto accepts it only when installed through Google Play, for example by internal app sharing.
The map needs Car App API level 7; older versions get the words alone.
